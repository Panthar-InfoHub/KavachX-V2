// Phase 7 health check: video live on VM, AI descriptions fresh, max on-time. Server-side only.
// Called every 30 min by cron-job.org (/api/cron/health) and by the "Check now" button.
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import * as vdb from "@/lib/videodb";
import { checkVideoLive } from "@/lib/vm-status";
import { checkStarting, reconnectFresh, switchOff, MAX_ON_MINUTES } from "@/lib/camera-ai";

/** A description older than this means VideoDB has stalled. */
const FRESH_DESCRIPTION_MS = 2 * 60_000;
const KEEP_DAYS = 30;

type Status = "healthy" | "warning" | "failed";

export interface CameraHealth {
  camera: string;
  status: Status;
  note: string | null;
}

export async function runHealthCheck(cameraId?: string): Promise<CameraHealth[]> {
  const cameras = await prisma.camera.findMany({
    where: cameraId ? { id: cameraId } : undefined,
    include: withLatest,
  });

  // All cameras in parallel (each video check waits 10 s).
  const results = await Promise.all(cameras.map(checkOne));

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

async function checkOne(cam: CameraWithLatest): Promise<CameraHealth> {
  const notes: string[] = [];
  let status = "healthy" as Status;
  const worse = (s: Status) => {
    if (s === "failed" || (s === "warning" && status === "healthy")) status = s;
  };

  // 1) Video on the VM
  const video = await checkVideoLive(cam.mediamtxPath, 10_000);
  if (!video.live) {
    worse("failed");
    notes.push(video.note ?? "No video");
  }

  // 2) VideoDB (only when AI is on or starting)
  const aiActive = cam.aiState === "on" || cam.aiState === "starting";
  let videodbOn = false;
  let lastDescriptionAt: Date | null = null;

  if (aiActive && cam.videodbStreamId) {
    try {
      videodbOn = (await vdb.getStream(cam.videodbStreamId)).status === "connected";
      if (cam.videodbDescriptionId) {
        const d = await vdb.latestDescription(cam.videodbStreamId, cam.videodbDescriptionId, 600);
        lastDescriptionAt = d ? new Date(d.end * 1000) : null;
      }
    } catch (e) {
      notes.push(`VideoDB unreachable: ${(e as Error).message}`);
    }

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

  const note = notes.length ? notes.join(" · ") : null;

  await prisma.healthCheck.create({
    data: {
      cameraId: cam.id,
      videoLive: video.live,
      bytesGrowing: video.bytesGrowing,
      videodbOn,
      lastDescriptionAt,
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
