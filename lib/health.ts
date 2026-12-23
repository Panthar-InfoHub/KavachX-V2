// Phase 7 health check: video live on VM, AI descriptions fresh, max on-time. Server-side only.
// Called every 30 min by cron-job.org (/api/cron/health) and by the "Check now" button.
// The scheduled run also stops leftover AI streams (lib/orphan-streams.ts).
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import * as vdb from "@/lib/videodb";
import { checkVideoLive } from "@/lib/vm-status";
import { checkStarting, reconnectFresh, switchOff, MAX_ON_MINUTES } from "@/lib/camera-ai";
import { findLeftoverStreams, stopLeftoverStreams } from "@/lib/orphan-streams";
import { saveMissingAlertClips } from "@/lib/clip-store";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import type { AiEngine } from "@/lib/generated/prisma/client";

/** A description older than this means VideoDB has stalled. */
const FRESH_DESCRIPTION_MS = 2 * 60_000;
const KEEP_DAYS = 30;
/** New engine: the watcher reports every minute; silent longer than this = not running. */
const WATCHER_SILENT_MS = 2 * 60_000;
/** New engine: even an unchanged scene is described at least every 10 min; allow some slack. */
const WATCHER_DESCRIPTION_MS = 15 * 60_000;
/** New engine: right after switching on, give the watcher this long before calling it failed. */
const WATCHER_START_GRACE_MS = 3 * 60_000;

type Status = "healthy" | "warning" | "failed";

export interface CameraHealth {
  camera: string;
  status: Status;
  note: string | null;
}

/** Scheduled check (cron) waits 10 s to be sure video bytes are growing; "Check now" uses 3 s. */
const SCHEDULED_GAP_MS = 10_000;

export async function runHealthCheck(cameraId?: string, gapMs = SCHEDULED_GAP_MS): Promise<CameraHealth[]> {
  // Scheduled run only: note running streams no switched-on camera owns (checked again below).
  const suspects = cameraId ? [] : await findLeftoverStreams().catch(() => []);

  const [cameras, master] = await Promise.all([
    prisma.camera.findMany({ where: cameraId ? { id: cameraId } : undefined, include: withLatest }),
    getMasterEngine(),
  ]);

  // All cameras in parallel.
  const results = await Promise.all(cameras.map((c) => checkOne(c, gapMs, effectiveEngine(c, master))));

  // Safety net: stop leftover streams that are still leftovers after the camera checks.
  const stopped = await stopLeftoverStreams(suspects).catch((e) => [
    `Leftover-stream check failed: ${(e as Error).message}`,
  ]);
  for (const line of stopped) results.push({ camera: "Leftover AI stream", status: "warning", note: line });

  // Scheduled run: save up to 3 alert clips to R2 that aren't saved yet (e.g. a failed upload).
  if (!cameraId) {
    const clips = await saveMissingAlertClips(3).catch((e) => ({ saved: 0, failed: [(e as Error).message] }));
    if (clips.saved || clips.failed.length) {
      results.push({
        camera: "Saved clips",
        status: clips.failed.length ? "warning" : "healthy",
        note: `Saved ${clips.saved} alert clip(s) to storage${clips.failed.length ? `; failed: ${clips.failed.join(" | ")}` : ""}`,
      });
    }
  }

  if (!cameraId) {
    await prisma.healthCheck.deleteMany({
      where: { checkedAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } },
    });
  }
  return results;
}

const withLatest = {
  healthChecks: { orderBy: { checkedAt: "desc" }, take: 1 },
  streamSessions: { where: { offAt: null }, orderBy: { onAt: "desc" }, take: 1 },
} satisfies Prisma.CameraInclude;

type CameraWithLatest = Prisma.CameraGetPayload<{ include: typeof withLatest }>;

/** Stream status + time of the latest description. Never throws (errors come back as text). */
async function readAiStatus(
  streamId: string,
  descriptionId: string | null
): Promise<{ on: boolean; lastDescriptionAt: Date | null; error?: string }> {
  try {
    const [stream, d] = await Promise.all([
      vdb.getStream(streamId),
      descriptionId ? vdb.latestDescription(streamId, descriptionId, 600) : null,
    ]);
    return { on: stream.status === "connected", lastDescriptionAt: d ? new Date(d.end * 1000) : null };
  } catch (e) {
    return { on: false, lastDescriptionAt: null, error: (e as Error).message };
  }
}

async function checkOne(cam: CameraWithLatest, gapMs: number, engine: AiEngine): Promise<CameraHealth> {
  const notes: string[] = [];
  let status = "healthy" as Status;
  const worse = (s: Status) => {
    if (s === "failed" || (s === "warning" && status === "healthy")) status = s;
  };

  if (engine === "WATCHER") return checkWatcherCamera(cam, gapMs, notes, () => status, worse);

  const aiActive = cam.aiState === "on" || cam.aiState === "starting";

  // 1) Video on the VM and 2) AI status — read at the same time (they don't depend on each other).
  const [video, ai] = await Promise.all([
    checkVideoLive(cam.mediamtxPath, gapMs),
    aiActive && cam.videodbStreamId ? readAiStatus(cam.videodbStreamId, cam.videodbDescriptionId) : null,
  ]);
  if (!video.live) {
    worse("failed");
    notes.push(video.note ?? "No video");
  }

  let videodbOn = false;
  let lastDescriptionAt: Date | null = null;

  if (aiActive && cam.videodbStreamId) {
    if (ai?.error) notes.push(`Kavach AI unreachable: ${ai.error}`);
    videodbOn = ai?.on ?? false;
    lastDescriptionAt = ai?.lastDescriptionAt ?? null;

    const onAt = cam.streamSessions[0]?.onAt ?? cam.lastOnAt;
    const onMinutes = onAt ? (Date.now() - onAt.getTime()) / 60_000 : 0;

    if (onMinutes >= MAX_ON_MINUTES) {
      // 3) Max on-time reached → switch off
      await switchOff(cam.id, undefined, `auto-off after ${MAX_ON_MINUTES} min limit`);
      worse("warning");
      notes.push(`AI switched off automatically after ${Math.round(onMinutes)} min (limit ${MAX_ON_MINUTES} min)`);
      videodbOn = false;
    } else if (!video.live) {
      // No video → AI can't work; stop paying for it.
      await switchOff(cam.id, "No video from camera — AI switched off to save credit");
      notes.push("AI switched off (no video)");
      videodbOn = false;
    } else if (cam.aiState === "starting") {
      const r = await checkStarting(cam.id);
      if (!r.ok) {
        worse("failed");
        notes.push(r.error);
      } else {
        worse("warning");
        notes.push(r.message ?? "AI is still starting");
      }
    } else {
      const fresh = lastDescriptionAt && Date.now() - lastDescriptionAt.getTime() < FRESH_DESCRIPTION_MS;
      if (!fresh) {
        // Stalled → one fresh reconnect (checkStarting gives up after 2 more minutes).
        worse("warning");
        try {
          await reconnectFresh(cam.id);
          notes.push("AI descriptions stalled — reconnected fresh");
        } catch (e) {
          await switchOff(cam.id, `AI stalled and reconnect failed: ${(e as Error).message}`);
          worse("failed");
          notes.push("AI stalled and reconnect failed — switched off");
        }
      }
    }
  } else if (cam.aiState === "error" && cam.aiError) {
    notes.push(`Last AI error: ${cam.aiError}`);
  }

  return record(cam, { videoLive: video.live, bytesGrowing: video.bytesGrowing, videodbOn, lastDescriptionAt, status }, notes);
}

/**
 * New engine (watcher on the VM): video live + the watcher reporting + a recent description.
 * Never calls the classic AI service, except to stop a classic stream left running (it costs money).
 */
async function checkWatcherCamera(
  cam: CameraWithLatest,
  gapMs: number,
  notes: string[],
  status: () => Status,
  worse: (s: Status) => void
): Promise<CameraHealth> {
  const [video, latest] = await Promise.all([
    checkVideoLive(cam.mediamtxPath, gapMs),
    prisma.description.findFirst({
      where: { cameraId: cam.id },
      orderBy: { capturedAt: "desc" },
      select: { capturedAt: true },
    }),
  ]);
  if (!video.live) {
    worse("failed");
    notes.push(video.note ?? "No video");
  }

  if (cam.aiState === "on" || cam.aiState === "starting") {
    await switchOff(cam.id, undefined, "camera moved to the new engine");
    worse("warning");
    notes.push("Classic AI was still running — switched off");
  }

  const lastDescriptionAt = latest?.capturedAt ?? null;
  if (cam.isOn && video.live) {
    const seen = cam.watcherLastSeenAt;
    // Just switched on: the watcher picks a camera up within a minute (it reads its settings every 60 s).
    const justOn = !!cam.lastOnAt && Date.now() - cam.lastOnAt.getTime() < WATCHER_START_GRACE_MS;
    if (justOn && (!seen || seen < cam.lastOnAt!)) {
      worse("warning");
      notes.push("New engine starting — first report within about a minute");
    } else if (!seen || Date.now() - seen.getTime() > WATCHER_SILENT_MS) {
      worse("failed");
      notes.push(
        `New engine not reporting${seen ? ` since ${seen.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""} — check kavach-watcher on the VM`
      );
    } else if (!lastDescriptionAt || Date.now() - lastDescriptionAt.getTime() > WATCHER_DESCRIPTION_MS) {
      worse("warning");
      notes.push("New engine running but no recent AI description");
    }
  }

  return record(
    cam,
    { videoLive: video.live, bytesGrowing: video.bytesGrowing, videodbOn: false, lastDescriptionAt, status: status() },
    notes
  );
}

/** Saves the health row and raises a System alert when a camera newly fails. */
async function record(
  cam: CameraWithLatest,
  r: { videoLive: boolean; bytesGrowing: boolean; videodbOn: boolean; lastDescriptionAt: Date | null; status: Status },
  notes: string[]
): Promise<CameraHealth> {
  const status = r.status;
  const note = notes.length ? notes.join(" · ") : null;

  await prisma.healthCheck.create({
    data: {
      cameraId: cam.id,
      videoLive: r.videoLive,
      bytesGrowing: r.bytesGrowing,
      videodbOn: r.videodbOn,
      lastDescriptionAt: r.lastDescriptionAt,
      status,
      note,
    },
  });

  // System alert only when a camera newly goes to "failed" (no repeat every 30 min).
  const previous = cam.healthChecks[0]?.status;
  if (status === "failed" && previous !== "failed") {
    const now = new Date();
    await prisma.alert.create({
      data: {
        type: "SYSTEM",
        cameraId: cam.id,
        startTime: now,
        endTime: now,
        reason: `Health check failed: ${note ?? "unknown problem"}`,
      },
    });
  }

  return { camera: cam.name, status, note };
}
