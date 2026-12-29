// Finds or makes one clip, for the clip page (/clip) and for the player inside the chat (/api/clip).
//   From Search:             stream=rts-…&start=<unix s>&end=<unix s>  (clip is made when opened)
//   From Alerts:             alert=<alertId>                           (clip link saved with the alert)
//   From Search, new engine: cam=<cameraId>&start&end                  (cut from the VM recording, saved in R2)
// Clips saved in Cloudflare R2 play from there (MP4). Otherwise the clip plays from the AI service
// straight away and is saved to R2 in the background, so the next play comes from R2. Server-side only.
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClip } from "@/lib/videodb";
import { findSearchClip, saveAlertClip, saveSearchClip, storedClipUrl, videoLink } from "@/lib/clip-store";
import { clipOnVm } from "@/lib/vm-worker";
import { WATCHER_CLIP_DAYS } from "@/lib/worker";

/** Seconds added before and after a search moment. */
const PAD = 5;
/** Longest clip we make from Search. */
const MAX_SECONDS = 10 * 60;
/** How far back the VM keeps its recording (hours): MediaMTX recordDeleteAfter 48h since 23 Dec. */
const RECORDING_HOURS = Number(process.env.RECORDING_HOURS) || 48;

export type ClipQuery = { stream?: string; cam?: string; start?: string; end?: string; alert?: string };
/** saved: playing the MP4 from R2 (true) or the AI service's stream (false).
 *  cover: hide the classic AI service's watermark (watcher clips have none). */
export type Clip = { src: string; cameraName: string; start: Date; end: Date; saved: boolean; cover: boolean; what?: { rule: string; reason: string } };

/** Throws an Error with words for the user (show it through brand()). */
export function findClip(q: ClipQuery): Promise<Clip> {
  return q.alert ? fromAlert(q.alert) : q.cam ? fromWatcherSearch(q) : fromSearch(q);
}

async function fromAlert(alertId: string): Promise<Clip> {
  const alert = await prisma.alert.findUnique({
    where: { id: alertId },
    include: { camera: true, storedClip: true, rule: { select: { textAsTyped: true } } },
  });
  if (!alert) throw new Error("This alert was not found.");
  const base = {
    cameraName: alert.camera.name,
    start: alert.startTime,
    end: alert.endTime,
    what: { rule: alert.rule?.textAsTyped ?? "Rule alert", reason: alert.reason },
  };

  if (alert.storedClip) {
    const clip = alert.storedClip;
    if (clip.expiresAt && clip.expiresAt < new Date()) {
      throw new Error("This clip has expired: alert clips are kept for 30 days.");
    }
    return { ...base, src: storedClipUrl(clip.key), saved: true, cover: clip.source !== "watcher" };
  }

  const src = videoLink(alert.clipUrl);
  if (!src) throw new Error("This alert has no clip.");
  after(() => saveAlertClip(alert.id).catch((e) => console.error("Clip save failed:", (e as Error).message))); // not saved yet (e.g. a failed upload) — try now
  return { ...base, src, saved: false, cover: true };
}

/** New engine: the moment is cut from the VM's own recording the first time, then played from R2. */
async function fromWatcherSearch(sp: ClipQuery): Promise<Clip> {
  const start = Number(sp.start);
  const end = Number(sp.end);
  if (!/^[a-z0-9-]{8,40}$/i.test(sp.cam ?? "") || !Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error("This clip link is not valid.");
  }
  const s0 = Math.floor(start - PAD);
  const s1 = Math.ceil(end + PAD);
  if (s1 - s0 > MAX_SECONDS) throw new Error("This clip is too long (max 10 minutes).");

  const cam = await prisma.camera.findUnique({ where: { id: sp.cam! }, select: { id: true, name: true, mediamtxPath: true } });
  if (!cam) throw new Error("This camera was not found.");
  const streamId = `watcher:${cam.id}`;
  const base = { cameraName: cam.name, start: new Date(s0 * 1000), end: new Date(s1 * 1000), saved: true, cover: false };

  const saved = await prisma.storedClip.findUnique({ where: { streamId_startS_endS: { streamId, startS: s0, endS: s1 } } });
  if (saved) {
    if (saved.expiresAt && saved.expiresAt < new Date()) throw new Error("This clip has expired: clips are kept for 30 days.");
    return { ...base, src: storedClipUrl(saved.key) };
  }

  const ageMs = Date.now() - s0 * 1000;
  if (ageMs > RECORDING_HOURS * 3_600_000) {
    throw new Error(`Video older than ${RECORDING_HOURS} hours is not kept on the video server, so this clip is not available.`);
  }
  if (Date.now() - s1 * 1000 < 10_000) throw new Error("This moment is still being recorded — try again in a few seconds.");

  const made = await clipOnVm(cam.mediamtxPath, new Date(s0 * 1000), s1 - s0);
  let row;
  try {
    row = await prisma.storedClip.create({
      data: {
        key: made.key,
        streamId,
        startS: s0,
        endS: s1,
        bytes: made.bytes,
        source: "watcher",
        expiresAt: new Date(Date.now() + WATCHER_CLIP_DAYS * 86_400_000),
      },
    });
  } catch {
    // Opened twice at the same moment: use the other one.
    row = await prisma.storedClip.findUniqueOrThrow({ where: { streamId_startS_endS: { streamId, startS: s0, endS: s1 } } });
  }
  return { ...base, src: storedClipUrl(row.key) };
}

async function fromSearch(sp: ClipQuery): Promise<Clip> {
  const stream = sp.stream ?? "";
  const start = Number(sp.start);
  const end = Number(sp.end);
  if (!/^rts-[0-9a-f-]+$/i.test(stream) || !Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error("This clip link is not valid.");
  }
  if (end - start > MAX_SECONDS) throw new Error("This clip is too long (max 10 minutes).");

  // The clip's window in whole seconds — the same numbers are used to find and to save it.
  const s0 = Math.floor(start - PAD);
  const s1 = Math.ceil(end + PAD);
  const base = { start: new Date(s0 * 1000), end: new Date(s1 * 1000) };

  const [saved, camera] = await Promise.all([
    findSearchClip(stream, s0, s1),
    prisma.camera.findFirst({
      where: {
        OR: [{ videodbStreamId: stream }, { streamSessions: { some: { videodbStreamId: stream } } }],
      },
      select: { name: true },
    }),
  ]);
  const cameraName = camera?.name ?? "Camera clip";

  // Played before: straight from R2, no AI-service call needed.
  if (saved) return { ...base, cameraName, src: saved.url, saved: true, cover: true };

  const made = await getClip(stream, s0, s1).catch((e: Error) => {
    throw new Error(`Could not make this clip: ${e.message}. The recording may not be stored for this time.`);
  });
  if (!made.streamUrl) throw new Error("Could not make this clip.");

  // First play: show it now from the AI service, and save it to R2 for next time.
  const m3u8 = made.streamUrl;
  after(() => saveSearchClip(stream, s0, s1, m3u8).catch((e) => console.error("Clip save failed:", (e as Error).message)));
  return { ...base, cameraName, src: m3u8, saved: false, cover: true };
}
