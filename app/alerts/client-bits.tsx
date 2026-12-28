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

/** Review tab with its count: lights up the moment it's clicked, with a spinner until the list arrives. */
export function Tab({ href, on, count, children }: { href: string; on: boolean; count: number; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={on ? "true" : undefined}
      className="flex-auto focus-visible:-outline-offset-2 md:flex-none"
    >
      <TabBody on={on} count={count}>
        {children}
      </TabBody>
    </Link>
  );
}

function TabBody({ on, count, children }: { on: boolean; count: number; children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span
      className={`flex h-14 flex-col items-center justify-center whitespace-nowrap rounded-button border px-1 text-xs transition-colors md:h-12 md:flex-row md:gap-2 md:rounded-none md:border-x-0 md:border-b-3 md:border-t-0 md:bg-transparent md:px-0 md:text-sm md:pointer-coarse:h-12 ${
        on || pending
          ? "border-line-strong bg-raised font-medium text-fg md:border-accent"
          : "border-transparent text-muted hover:text-fg"
      }`}
    >
      {children}
      <span className="flex h-5 items-center text-xs text-muted tabular">
        {pending ? <Loader2 size={12} aria-hidden className="animate-spin" /> : count}
      </span>
    </span>
  );
}

/** Drop-down filter: picking an option opens that option's address. */
export function FilterSelect(props: {
  label: string;
  value: string;
  options: { value: string; label: string; href: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(props.value);
  return (
    <select
      aria-label={props.label}
      aria-busy={pending}
      value={shown}
      onChange={(e) => {
        const next = props.options.find((o) => o.value === e.target.value);
        if (!next) return;
        startTransition(() => {
          setShown(next.value);
          router.push(next.href, { scroll: false });
        });
      }}
      className={`h-10 min-w-0 flex-1 md:flex-initial md:px-3 rounded-button border border-line-strong bg-raised px-2 text-xs pointer-coarse:h-11 pointer-coarse:flex-1 pointer-coarse:text-sm capitalize text-fg hover:border-subtle ${
        pending ? "opacity-50" : ""
      }`}
    >
      {props.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

type Review = "unreviewed" | "correct" | "false_alarm";

const verdictLook: Record<Exclude<Review, "unreviewed">, { text: string; tag: string; icon: React.ReactNode }> = {
  correct: { text: "Correct", tag: tag.success, icon: <Check size={12} aria-hidden /> },
  false_alarm: { text: "False alarm", tag: tag.danger, icon: <X size={12} aria-hidden /> },
};

/**
 * One rule alert: the picture first, then what happened. Asks "Was this right?" until a verdict is given;
 * then the verdict shows, with a small button to change to the other one.
 */
export function AlertCard(props: { alertId: string; review: Review; picture: React.ReactNode; children: React.ReactNode }) {
  const [, startTransition] = useTransition();
  // The verdict shows the moment you click; the save happens in the background.
  const [shown, setShown] = useOptimistic<Review>(props.review);
  const give = (r: Review) =>
    startTransition(async () => {
      setShown(r);
      await reviewAlertAction(props.alertId, r);
    });

  return (
    <li className={`${card} flex flex-col overflow-hidden`}>
      {props.picture}
      <div className="flex flex-1 flex-col p-5">
        {props.children}
        <div className="mt-auto flex min-h-12 flex-wrap items-center gap-2 pt-4">
          {shown === "unreviewed" ? (
            <>
              <span className="w-full text-xs text-muted">Was this right?</span>
              <button type="button" onClick={() => give("correct")} className={`${button.small} flex-1`}>
                <Check size={12} aria-hidden className="text-success" /> Correct
              </button>
              <button type="button" onClick={() => give("false_alarm")} className={`${button.small} flex-1`}>
                <X size={12} aria-hidden className="text-danger" /> False alarm
              </button>
            </>
          ) : (
            <>
              <span className={`${verdictLook[shown].tag} mr-auto`}>
                {verdictLook[shown].icon}
                {verdictLook[shown].text}
              </span>
              <button
                type="button"
                onClick={() => give(shown === "correct" ? "false_alarm" : "correct")}
                className={button.ghost}
              >
                {shown === "correct" ? "Change to false alarm" : "Change to correct"}
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
