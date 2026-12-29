"use client";
// The moments under an answer. A clip plays right here, in the conversation: the owner never leaves the chat.
import { Loader2, Play, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { ChatMoment } from "@/lib/chat/types";
import { button, ErrorNote } from "../ui";
import { talk } from "./talk";

// The player is only downloaded when a clip is opened.
const ClipPlayer = dynamic(() => import("../clip/player").then((m) => m.ClipPlayer), { loading: () => <Preparing /> });

export function Moments({ moments }: { moments: ChatMoment[] }) {
  /** One clip of an answer is open at a time. */
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="mt-4 divide-y divide-line rounded-inner border border-line bg-surface px-3 sm:px-4">
      {moments.map((m) => {
        const playing = m.href !== null && m.href === open;
        return (
          <li key={m.label + m.href} className="py-2 text-sm">
            <div className="flex min-h-8 items-center justify-between gap-4">
              <span className="text-muted tabular">{m.label}</span>
              {m.href ? (
                <button
                  type="button"
                  aria-expanded={playing}
                  aria-label={`${playing ? "Close" : "Play"} clip: ${m.label}`}
                  onClick={() => setOpen(playing ? null : m.href)}
                  className={`${button.small} shrink-0`}
                >
                  {playing ? <X size={12} aria-hidden /> : <Play size={12} aria-hidden />} {playing ? "Close" : "Play clip"}
                </button>
              ) : (
                <span className="shrink-0 text-xs text-subtle">Clip no longer kept</span>
              )}
            </div>
            {playing && <InlineClip href={m.href!} />}
          </li>
        );
      })}
    </ul>
  );
}

/** href = the clip's link as saved with the answer: /clip?… */
function InlineClip({ href }: { href: string }) {
  const [clip, setClip] = useState<{ src: string; cover: boolean } | null>(null);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    const stop = new AbortController();
    talk<{ src: string; cover: boolean }>(`/api/clip${href.slice(href.indexOf("?"))}`, { signal: stop.signal }).then(
      (c) => !stop.signal.aborted && setClip(c),
      (e: Error) => !stop.signal.aborted && setError(e.message)
    );
    return () => stop.abort();
  }, [href]);

  return (
    // The scroll margins keep it clear of the buttons above and the question box below.
    <div ref={box} className="max-w-lg scroll-mb-48 scroll-mt-32 pb-2 pt-3 lg:scroll-mb-32 lg:scroll-mt-20">
      {error ? <ErrorNote>{error}</ErrorNote> : clip ? <ClipPlayer src={clip.src} cover={clip.cover} /> : <Preparing />}
    </div>
  );
}

/** As big as the player with its bar, so nothing jumps when the video arrives. */
function Preparing() {
  return (
    <div role="status" className="overflow-hidden rounded-card border border-line bg-video text-sm text-on-video">
      <div className="flex aspect-[704/576] items-center justify-center gap-2">
        <Loader2 size={16} aria-hidden className="animate-spin" /> Preparing the clip…
      </div>
      <div className="h-16 border-t border-line bg-surface" />
    </div>
  );
}
