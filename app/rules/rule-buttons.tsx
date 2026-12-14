"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Loader2, Pause, Play, Trash2 } from "lucide-react";
import { button } from "../ui";
import { pauseRuleAction, resumeRuleAction, deleteRuleAction } from "./actions";

type Status = "active" | "paused" | "deleting";

export function RuleButtons({ ruleId, status }: { ruleId: string; status: "active" | "paused" }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Shows the new state the moment you click; the server catches up in the background.
  const [shown, setShown] = useOptimistic<Status>(status);

  function act(next: Status, fn: (id: string) => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      setShown(next);
      const r = await fn(ruleId);
      if (!r.ok) setError(r.error ?? "Failed");
    });
  }

  if (shown === "deleting") {
    return (
      <p role="status" className="flex shrink-0 items-center gap-2 text-xs text-subtle">
        <Loader2 size={12} aria-hidden className="animate-spin" /> Deleting…
      </p>
    );
  }

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      {pending && (
        <span role="status" className="flex items-center gap-1 text-xs text-subtle">
          <Loader2 size={12} aria-hidden className="animate-spin" /> Saving…
        </span>
      )}
      {shown === "active" ? (
        <button type="button" disabled={pending} onClick={() => act("paused", pauseRuleAction)} className={button.small}>
          <Pause size={12} aria-hidden /> Pause
        </button>
      ) : (
        <button type="button" disabled={pending} onClick={() => act("active", resumeRuleAction)} className={button.small}>
          <Play size={12} aria-hidden /> Resume
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (confirm("Delete this rule? Its past alerts are kept.")) act("deleting", deleteRuleAction);
        }}
        className={`${button.small} hover:border-danger hover:text-danger`}
      >
        <Trash2 size={12} aria-hidden /> Delete
      </button>
      {error && (
        <p role="alert" className="w-full text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
