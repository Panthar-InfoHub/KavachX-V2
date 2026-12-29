// Our own clip page, so clips from Alerts, Search and Today play inside the app (links: see lib/clip.ts).
// The chat plays its clips in the answer itself (app/ask/clip.tsx).
import { Suspense } from "react";
import { preconnect } from "react-dom";
import { connection } from "next/server";
import { type Clip, type ClipQuery, findClip } from "@/lib/clip";
import { brand } from "@/lib/videodb";
import { BackButton, ClipMessage, ClipPlayer } from "./player";
import { clockSeconds, fullDate } from "@/lib/when";

export const metadata = { title: "Replay | Kavach X" };
// Saving a clip to R2 runs after the page is sent (~10 s); allow time for it.
export const maxDuration = 60;

/** The clip list (.m3u8) comes from the clip's own host; the video pieces come from this one (seen 14 Dec). */
const VIDEO_PIECES_ORIGIN = "https://rt.cdn.videodb.io";

export default function ClipPage(props: PageProps<"/clip">) {
  return (
    <Suspense fallback={<Frame title="Loading clip…" fallback="/search" body={<ClipMessage text="Preparing the clip…" />} />}>
      <ClipContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ClipContent({ searchParams }: { searchParams: PageProps<"/clip">["searchParams"] }) {
  await connection();
  const sp = (await searchParams) as ClipQuery;
  const fallback = sp.alert ? "/alerts" : "/search";

  let clip: Clip;
  try {
    clip = await findClip(sp);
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

function timeRange(start: Date, end: Date): string {
  return `${fullDate(start)}, ${clockSeconds(start)} to ${clockSeconds(end)}`;
}
