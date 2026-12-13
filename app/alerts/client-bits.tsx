"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewAlertAction } from "./actions";

/** Re-reads the page from the server every few seconds (new alerts appear on their own). */
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

type Review = "unreviewed" | "correct" | "false_alarm";

export function ReviewButtons({ alertId, review }: { alertId: string; review: Review }) {
  const [pending, startTransition] = useTransition();
  const set = (r: Review) => startTransition(async () => void (await reviewAlertAction(alertId, r)));

  const base = "rounded-md border px-2.5 py-1 text-xs disabled:opacity-50";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => set(review === "correct" ? "unreviewed" : "correct")}
        className={`${base} ${
          review === "correct"
            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
            : "border-white/10 text-slate-300 hover:bg-white/5"
        }`}
      >
        ✓ Correct
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => set(review === "false_alarm" ? "unreviewed" : "false_alarm")}
        className={`${base} ${
          review === "false_alarm"
            ? "border-red-500/40 bg-red-500/15 text-red-300"
            : "border-white/10 text-slate-300 hover:bg-white/5"
        }`}
      >
        ✕ False alarm
      </button>
    </div>
  );
}
