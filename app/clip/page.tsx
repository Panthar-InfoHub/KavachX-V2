// Our own clip page, so clips play inside the app.
//   From Search: /clip?stream=rts-…&start=<unix s>&end=<unix s>  (clip is made when opened)
//   From Alerts: /clip?alert=<alertId>                            (clip link saved with the alert)
//   From Search, new engine: /clip?cam=<cameraId>&start&end      (cut from the VM recording, saved in R2)
// Clips saved in Cloudflare R2 play from there (MP4). Otherwise the clip plays from the AI service
// straight away and is saved to R2 in the background, so the next play comes from R2.
import { Suspense } from "react";
import { preconnect } from "react-dom";
import { after, connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { brand, getClip } from "@/lib/videodb";
import { findSearchClip, saveAlertClip, saveSearchClip, storedClipUrl, videoLink } from "@/lib/clip-store";
import { BackButton, ClipMessage, ClipPlayer } from "./player";
import { clipOnVm } from "@/lib/vm-worker";
import { clockSeconds, fullDate } from "@/lib/when";
import { WATCHER_CLIP_DAYS } from "@/lib/worker";

export const metadata = { title: "Replay | Kavach X" };
// Saving a clip to R2 runs after the page is sent (~10 s); allow time for it.
export const maxDuration = 60;

/** Seconds added before and after a search moment. */
const PAD = 5;
/** Longest clip we make from Search. */
const MAX_SECONDS = 10 * 60;
/** The clip list (.m3u8) comes from the clip's own host; the video pieces come from this one (seen 14 Dec). */
const VIDEO_PIECES_ORIGIN = "https://rt.cdn.videodb.io";

type Search = { stream?: string; cam?: string; start?: string; end?: string; alert?: string };
/** How far back the VM keeps its recording (hours): MediaMTX recordDeleteAfter 48h since 23 Dec. */
const RECORDING_HOURS = Number(process.env.RECORDING_HOURS) || 48;
/** saved: playing the MP4 from R2 (true) or the AI service's stream (false).
 *  cover: hide the classic AI service's watermark (watcher clips have none). */
type Clip = { src: string; cameraName: string; start: Date; end: Date; saved: boolean; cover: boolean; what?: { rule: string; reason: string } };

export default function ClipPage(props: PageProps<"/clip">) {
  return (
    <Suspense fallback={<Frame title="Loading clip…" fallback="/search" body={<ClipMessage text="Preparing the clip…" />} />}>
      <ClipContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ClipContent({ searchParams }: { searchParams: PageProps<"/clip">["searchParams"] }) {
  await connection();
  const sp = (await searchParams) as Search;
  const fallback = sp.alert ? "/alerts" : "/search";

  let clip: Clip;
  try {
    clip = sp.alert ? await fromAlert(sp.alert) : sp.cam ? await fromWatcherSearch(sp) : await fromSearch(sp);
  } catch (e) {
    return (
      <Frame
        title="Clip not available"
        fallback={fallback}
        body={<ClipMessage text={brand((e as Error).message)} />}
      />
    );
  }

  // Open the connections to the video servers now, so the first piece of video arrives sooner.
  preconnect(new URL(clip.src).origin, { crossOrigin: "anonymous" });
  if (!clip.saved) preconnect(VIDEO_PIECES_ORIGIN, { crossOrigin: "anonymous" });

  return (
    <Frame
      title={clip.cameraName}
      subtitle={timeRange(clip.start, clip.end)}
      fallback={fallback}
      what={clip.what}
      body={<ClipPlayer src={clip.src} cover={clip.cover} />}
    />
  );
}

function Frame(props: { title: string; subtitle?: string; fallback: string; what?: Clip["what"]; body: React.ReactNode }) {
  return (
    <div>
      <div className="mb-6">
        <BackButton fallback={props.fallback} />
      </div>
      {/* Wide screens: player left, details right. Phones and tablets: name, player, then why the alert was raised. */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,704px)_minmax(16rem,1fr)] xl:grid-rows-[auto_1fr] xl:gap-x-8">
        <div className="xl:col-start-2">
          <h1 className="text-xl capitalize text-fg sm:text-2xl">{props.title}</h1>
          {props.subtitle && <p className="mt-2 text-sm text-muted tabular">{props.subtitle}</p>}
        </div>
        <div className="min-w-0 xl:col-start-1 xl:row-span-2 xl:row-start-1">{props.body}</div>
        {props.what && (
          <div className="rounded-card bg-surface p-5 shadow-card border border-line xl:col-start-2 xl:self-start">
            {/* The rule, and what the AI said it saw. */}
            <h2 className="text-lg text-fg first-letter:uppercase">{props.what.rule}</h2>
            <p className="mt-3 text-base text-muted">{props.what.reason}</p>
          </div>
        )}
      </div>
    </div>
  );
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
async function fromWatcherSearch(sp: Search): Promise<Clip> {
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

async function fromSearch(sp: Search): Promise<Clip> {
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

function timeRange(start: Date, end: Date): string {
  return `${fullDate(start)}, ${clockSeconds(start)} to ${clockSeconds(end)}`;
}
