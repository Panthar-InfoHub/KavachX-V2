"use client";

import { useEffect, useOptimistic, useRef, useTransition } from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { button, card, tag } from "../ui";
import { reviewAlertAction } from "./actions";

/**
 * Checks every few seconds whether a NEW alert arrived (a tiny request), and only then
 * re-reads the page. Replaces reloading the whole page every 5 s.
 */
export function AutoRefresh({ latestId, seconds = 10 }: { latestId: string | null; seconds?: number }) {
  const router = useRouter();
  const known = useRef(latestId);
  useEffect(() => {
    known.current = latestId; // after a refresh, the page passes the newest id
  }, [latestId]);

  useEffect(() => {
    const t = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/alerts/latest", { cache: "no-store" });
        const { latestId: now } = (await res.json()) as { latestId: string | null };
        if (now !== known.current) {
          known.current = now;
          router.refresh();
        }
      } catch {
        // offline for a moment: try again next tick
      }
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

/** Filter chip: lights up the moment it's clicked, with a pulse until the list arrives. */
export function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} className="contents">
      <ChipBody on={on}>{children}</ChipBody>
    </Link>
  );
}

function ChipBody({ on, children }: { on: boolean; children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  const lit = on || pending;
  return (
    <span
      className={`inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs transition-colors ${
        lit
          ? "border-accent bg-accent-soft font-medium text-accent-text"
          : "border-line text-muted hover:border-line-strong hover:text-fg"
      }`}
    >
      {children}
      {pending && <Loader2 size={12} aria-hidden className="animate-spin" />}
    </span>
  );
}

type Review = "unreviewed" | "correct" | "false_alarm";

const reviewLook: Record<Review, { text: string; tag: string; icon: React.ReactNode }> = {
  unreviewed: { text: "To be reviewed", tag: tag.warning, icon: null },
  correct: { text: "Correct", tag: tag.success, icon: <Check size={12} aria-hidden /> },
  false_alarm: { text: "False alarm", tag: tag.danger, icon: <X size={12} aria-hidden /> },
};

/**
 * One alert. Rule alerts show their review as a tag at the top:
 * "To be reviewed" + the two buttons, or — once a verdict is given — the verdict tag
 * with a small button beside it to change to the other verdict.
 */
export function AlertCard(props: {
  alertId: string;
  review: Review;
  sop: boolean;
  typeBadge: React.ReactNode;
  title: string;
  aside: React.ReactNode;
  children: React.ReactNode;
}) {
  const [, startTransition] = useTransition();
  // The verdict shows the moment you click; the save happens in the background.
  const [shown, setShown] = useOptimistic<Review>(props.review);
  const give = (r: Review) =>
    startTransition(async () => {
      setShown(r);
      await reviewAlertAction(props.alertId, r);
    });

  const look = reviewLook[shown];

  return (
    <li className={`${card} p-4 sm:p-6`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {props.typeBadge}
            {props.sop && (
              <span className={look.tag}>
                {look.icon}
                {look.text}
              </span>
            )}
            {/* Verdict given: offer the other one beside the tag, in case it was the wrong click. */}
            {props.sop && shown !== "unreviewed" && (
              <button
                type="button"
                onClick={() => give(shown === "correct" ? "false_alarm" : "correct")}
                className={button.ghost}
              >
                {shown === "correct" ? "Change to false alarm" : "Change to correct"}
              </button>
            )}
          </div>
          <p className="mt-2 text-base font-medium text-fg">{props.title}</p>
          {props.children}
        </div>
        {props.aside}
      </div>
      {props.sop && shown === "unreviewed" && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <span className="mr-2 text-xs text-subtle">Was this alert right?</span>
          <button type="button" onClick={() => give("correct")} className={button.small}>
            <Check size={12} aria-hidden className="text-success" /> Correct
          </button>
          <button type="button" onClick={() => give("false_alarm")} className={button.small}>
            <X size={12} aria-hidden className="text-danger" /> False alarm
          </button>
        </div>
      )}
    </li>
  );
}
