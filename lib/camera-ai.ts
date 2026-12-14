// Turning a camera's AI on and off, with the safety checks from the plan.
// Used by the Cameras page (Phase 6) and the health check (Phase 7). Server-side only.
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import * as vdb from "@/lib/videodb";
import { checkVideoLive } from "@/lib/vm-status";
import { attachRules } from "@/lib/rules";

/** VideoDB cost estimate while a camera's AI is on. */
export const COST_PER_CAMERA_HOUR_USD = 1;
/** Auto-off limit, enforced by the health check. AI_MAX_ON_MINUTES overrides it (e.g. 1 for testing). */
export const MAX_ON_MINUTES = Number(process.env.AI_MAX_ON_MINUTES) || 120;
export const MAX_ON_HOURS = MAX_ON_MINUTES / 60;
/** How long to wait for the first description before reconnecting fresh. */
export const START_WAIT_MS = 2 * 60_000;
/** Refuse to switch on below this credit. Warn below LOW_CREDIT_USD. */
export const MIN_CREDIT_USD = 0.5;
export const LOW_CREDIT_USD = 3;
/** Gap between the two VM reads that prove video bytes are growing (Switch On and Check now). */
export const VIDEO_CHECK_GAP_MS = 3_000;

export type Result = { ok: true; message?: string } | { ok: false; error: string };

export async function creditBalance(): Promise<number | null> {
  try {
    const u = await vdb.getUsage(8_000); // give up after 8 s: the page shows "—" + refresh instead of waiting
    return typeof u.credit_balance === "number" ? u.credit_balance : null;
  } catch {
    return null;
  }
}

/** Cache tag for the credit shown on the Cameras page (the ↻ button clears it). */
export const CREDIT_TAG = "ai-credit";

/**
 * Credit for display: remembered for about 1 minute so page loads and button clicks don't wait
 * ~0.8 s for the AI service each time. switchOn still checks the live balance.
 */
export async function cachedCreditBalance(): Promise<number | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 120 });
  cacheTag(CREDIT_TAG);
  return creditBalance();
}

/** On flow: credit check → video live check → start VideoDB → state "starting". */
export async function switchOn(cameraId: string): Promise<Result> {
  const cam = await prisma.camera.findUniqueOrThrow({ where: { id: cameraId } });
  if (cam.aiState === "on" || cam.aiState === "starting") return { ok: true };

  // Both checks at the same time (they don't depend on each other).
  const [credit, video] = await Promise.all([
    creditBalance(),
    checkVideoLive(cam.mediamtxPath, VIDEO_CHECK_GAP_MS),
  ]);
  if (credit !== null && credit < MIN_CREDIT_USD) {
    return { ok: false, error: `AI credit too low ($${credit.toFixed(2)}). Top up first.` };
  }
  if (!video.live) {
    return { ok: false, error: video.note ?? "Camera video is not live" };
  }

  let ids: { streamId: string; descriptionId: string };
  try {
    ids = await vdb.turnOn(cam);
  } catch (e) {
    // Reusing the old stream failed → start a brand-new one.
    if (!cam.videodbStreamId) {
      return { ok: false, error: `Kavach AI: ${(e as Error).message}` };
    }
    try {
      ids = await connectFresh(cam);
    } catch (e2) {
      return { ok: false, error: `Kavach AI: ${(e2 as Error).message}` };
    }
  }

  // Two plain writes (the HTTP database mode has no transactions). The camera row goes first:
  // it holds the stream ids, so the app can always find and switch off what was just started.
  const now = new Date();
  await prisma.camera.update({
    where: { id: cam.id },
    data: {
      videodbStreamId: ids.streamId,
      videodbDescriptionId: ids.descriptionId,
      isOn: true,
      aiState: "starting",
      aiError: null,
      startingSince: now,
      freshRetried: false,
      lastOnAt: now,
    },
  });
  await prisma.streamSession.create({
    data: { cameraId: cam.id, videodbStreamId: ids.streamId, onAt: now },
  });

  // Attach this camera's active SOP rules to the descriptions (best-effort).
  let ruleNote = "";
  try {
    const n = await attachRules(cam.id, ids.streamId, ids.descriptionId);
    if (n) ruleNote = ` · ${n} rule${n === 1 ? "" : "s"} attached`;
  } catch (e) {
    ruleNote = ` · rules not attached: ${(e as Error).message}`;
  }
  return { ok: true, message: `Starting… waiting for the first AI description${ruleNote}` };
}

/**
 * While "starting": becomes "on" once a description arrives.
 * No description after 2 min → reconnect fresh once; still nothing after 2 more min → off with error.
 */
export async function checkStarting(cameraId: string): Promise<Result> {
  const cam = await prisma.camera.findUniqueOrThrow({ where: { id: cameraId } });
  if (cam.aiState !== "starting" || !cam.videodbStreamId || !cam.videodbDescriptionId) {
    return { ok: true };
  }
  const since = cam.startingSince ?? new Date();

  const latest = await vdb
    .latestDescription(cam.videodbStreamId, cam.videodbDescriptionId, 180)
    .catch(() => null);

  if (latest && latest.end * 1000 >= since.getTime()) {
    await prisma.camera.update({ where: { id: cam.id }, data: { aiState: "on", aiError: null } });
    return { ok: true, message: "AI is on" };
  }

  if (Date.now() - since.getTime() < START_WAIT_MS) return { ok: true };

  if (!cam.freshRetried) {
    try {
      await reconnectFresh(cam.id);
      return { ok: true, message: "No description yet — reconnected fresh, waiting again" };
    } catch (e) {
      await switchOff(cam.id, `Reconnect failed: ${(e as Error).message}`);
      return { ok: false, error: `Reconnect failed: ${(e as Error).message}` };
    }
  }

  const msg = "No AI description after 2 tries — switched off. Check the camera on the VM.";
  await switchOff(cam.id, msg);
  return { ok: false, error: msg };
}

/** Stops the old VideoDB stream, connects a new one, re-attaches active rules. Also used by Phase 7. */
export async function reconnectFresh(cameraId: string): Promise<void> {
  const cam = await prisma.camera.findUniqueOrThrow({ where: { id: cameraId } });

  if (cam.videodbStreamId) {
    await vdb.turnOff(cam.videodbStreamId, cam.videodbDescriptionId).catch(() => {});
  }
  const ids = await connectFresh(cam);

  // Re-attach active rules to the new descriptions.
  await attachRules(cam.id, ids.streamId, ids.descriptionId);

  await prisma.camera.update({
    where: { id: cam.id },
    data: {
      videodbStreamId: ids.streamId,
      videodbDescriptionId: ids.descriptionId,
      aiState: "starting",
      startingSince: new Date(),
      freshRetried: true,
    },
  });
  // The open session now records the new stream (for clips).
  await prisma.streamSession.updateMany({
    where: { cameraId: cam.id, offAt: null },
    data: { videodbStreamId: ids.streamId },
  });
}

async function connectFresh(cam: { name: string; mediamtxPath: string; aiInstructions: string }) {
  return vdb.turnOn({ ...cam, videodbStreamId: null, videodbDescriptionId: null });
}

/**
 * Off flow: stop VideoDB, close the session with minutes + cost.
 * errorMsg → state "error" instead of "off". reason → saved on the session (e.g. auto-off).
 */
export async function switchOff(cameraId: string, errorMsg?: string, reason?: string): Promise<Result> {
  const cam = await prisma.camera.findUniqueOrThrow({ where: { id: cameraId } });

  let stopError: string | null = null;
  if (cam.videodbStreamId) {
    await vdb
      .turnOff(cam.videodbStreamId, cam.videodbDescriptionId)
      .catch((e) => (stopError = (e as Error).message));
  }

  const now = new Date();
  const open = await prisma.streamSession.findMany({ where: { cameraId: cam.id, offAt: null } });
  for (const s of open) {
    const minutes = (now.getTime() - s.onAt.getTime()) / 60_000;
    await prisma.streamSession.update({
      where: { id: s.id },
      data: {
        offAt: now,
        offReason: errorMsg ?? reason ?? "switched off",
        minutes: Math.round(minutes * 10) / 10,
        estimatedCostUsd: Math.round((minutes / 60) * COST_PER_CAMERA_HOUR_USD * 100) / 100,
      },
    });
  }

  await prisma.camera.update({
    where: { id: cam.id },
    data: {
      isOn: false,
      aiState: errorMsg ? "error" : "off",
      aiError: errorMsg ?? null,
      startingSince: null,
    },
  });

  if (stopError) {
    return { ok: false, error: `Marked off, but Kavach AI did not confirm the stop (${stopError}). Try again.` };
  }
  return { ok: true };
}
