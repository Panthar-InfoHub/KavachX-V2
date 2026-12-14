// Our own clip page, so clips play inside the app.
//   From Search: /clip?stream=rts-…&start=<unix s>&end=<unix s>  (clip is made when opened)
//   From Alerts: /clip?alert=<alertId>                            (clip link saved with the alert)
import { Suspense } from "react";
import { preconnect } from "react-dom";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { brand, getClip } from "@/lib/videodb";
import { BackButton, ClipMessage, ClipPlayer } from "./player";

export const metadata = { title: "Clip · Kavach X" };
export const maxDuration = 30;

/** Seconds added before and after a search moment. */
const PAD = 5;
/** Longest clip we make from Search. */
const MAX_SECONDS = 10 * 60;
/** The clip list (.m3u8) comes from the clip's own host; the video pieces come from this one (seen 14 Dec). */
const VIDEO_PIECES_ORIGIN = "https://rt.cdn.videodb.io";

type Search = { stream?: string; start?: string; end?: string; alert?: string };
type Clip = { src: string; cameraName: string; start: Date; end: Date };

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
    clip = sp.alert ? await fromAlert(sp.alert) : await fromSearch(sp);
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
  preconnect(VIDEO_PIECES_ORIGIN, { crossOrigin: "anonymous" });

  return (
    <Frame
      title={clip.cameraName}
      subtitle={timeRange(clip.start, clip.end)}
      fallback={fallback}
      body={<ClipPlayer src={clip.src} />}
    />
  );
}

function Frame(props: { title: string; subtitle?: string; fallback: string; body: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl capitalize text-fg sm:text-2xl">{props.title}</h1>
          {props.subtitle && <p className="mt-2 text-sm text-muted tabular">{props.subtitle}</p>}
        </div>
        <BackButton fallback={props.fallback} />
      </div>
      {props.body}
    </div>
  );
}

async function fromAlert(alertId: string): Promise<Clip> {
  const alert = await prisma.alert.findUnique({ where: { id: alertId }, include: { camera: true } });
  if (!alert) throw new Error("This alert was not found.");
  const src = videoLink(alert.clipUrl);
  if (!src) throw new Error("This alert has no clip.");
  return { src, cameraName: alert.camera.name, start: alert.startTime, end: alert.endTime };
}

async function fromSearch(sp: Search): Promise<Clip> {
  const stream = sp.stream ?? "";
  const start = Number(sp.start);
  const end = Number(sp.end);
  if (!/^rts-[0-9a-f-]+$/i.test(stream) || !Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error("This clip link is not valid.");
  }
  if (end - start > MAX_SECONDS) throw new Error("This clip is too long (max 10 minutes).");

  const [made, camera] = await Promise.all([
    getClip(stream, start - PAD, end + PAD).catch((e: Error) => {
      throw new Error(`Could not make this clip: ${e.message}. The recording may not be stored for this time.`);
    }),
    prisma.camera.findFirst({
      where: {
        OR: [{ videodbStreamId: stream }, { streamSessions: { some: { videodbStreamId: stream } } }],
      },
      select: { name: true },
    }),
  ]);
  if (!made.streamUrl) throw new Error("Could not make this clip.");

  return {
    src: made.streamUrl,
    cameraName: camera?.name ?? "Camera clip",
    start: new Date((start - PAD) * 1000),
    end: new Date((end + PAD) * 1000),
  };
}

/** Saved links are either the direct video (.m3u8) or an older player link that carries it as ?url=. */
function videoLink(saved: string | null): string | null {
  if (!saved) return null;
  try {
    const u = new URL(saved);
    const inner = u.searchParams.get("url");
    const src = inner ? new URL(inner) : u;
    return src.protocol === "https:" ? src.toString() : null;
  } catch {
    return null;
  }
}

function timeRange(start: Date, end: Date): string {
  const day = start.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" });
  const t = (d: Date) => d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", timeStyle: "medium" });
  return `${day} · ${t(start)} – ${t(end)}`;
}
