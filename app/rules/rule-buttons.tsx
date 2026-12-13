"use client";

import { useState, useTransition } from "react";
import { pauseRuleAction, resumeRuleAction, deleteRuleAction } from "./actions";

export function RuleButtons({ ruleId, status }: { ruleId: string; status: "active" | "paused" }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function act(fn: (id: string) => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const r = await fn(ruleId);
      if (!r.ok) setError(r.error ?? "Failed");
    });
  }

  const btn =
    "rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-50";

  return (
    <div className="flex shrink-0 items-center gap-2">
      {status === "active" ? (
        <button type="button" disabled={pending} onClick={() => act(pauseRuleAction)} className={btn}>
          Pause
        </button>
      ) : (
        <button type="button" disabled={pending} onClick={() => act(resumeRuleAction)} className={btn}>
          Resume
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (confirm("Delete this rule? Its past alerts are kept.")) act(deleteRuleAction);
        }}
        className={`${btn} hover:border-red-500/40 hover:text-red-300`}
      >
        Delete
      </button>
      {error && <span className="text-xs text-red-300">{error}</span>}
    </div>
  );
}
