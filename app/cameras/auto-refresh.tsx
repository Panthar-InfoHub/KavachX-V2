"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Keeps the camera cards' AI descriptions current without reloading the page.
 * New engine: a tiny check every 10 s; the page re-reads only when a new description arrived
 * or a problem came or went.
 * Classic engine on: its live description comes from the AI service, so the page re-reads every 30 s.
 */
export function AutoRefresh(props: { latestId: string | null; problems: string; classicOn: boolean }) {
  const router = useRouter();
  const known = useRef(`${props.latestId}|${props.problems}`);
  useEffect(() => {
    known.current = `${props.latestId}|${props.problems}`; // after a refresh, the page passes the newest state
  }, [props.latestId, props.problems]);

  useEffect(() => {
    let ticks = 0;
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      ticks++;
      if (props.classicOn && ticks % 3 === 0) {
        router.refresh();
        return;
      }
      try {
        const res = await fetch("/api/cameras/latest", { cache: "no-store" });
        const { latestId, problems } = (await res.json()) as { latestId: string | null; problems: string };
        const state = `${latestId}|${problems}`;
        if (res.ok && state !== known.current) {
          known.current = state;
          router.refresh();
        }
      } catch {
        // offline for a moment: try again next tick
      }
    }, 10_000);
    return () => clearInterval(t);
  }, [router, props.classicOn]);
  return null;
}
