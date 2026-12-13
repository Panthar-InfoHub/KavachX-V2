"use client";

import { useState, useTransition } from "react";
import { checkHealthAction } from "./actions";

type Status = "healthy" | "warning" | "failed";

const look: Record<Status | "none", { dot: string; text: string; label: string }> = {
  healthy: { dot: "bg-emerald-400", text: "text-emerald-300", label: "Healthy" },
  warning: { dot: "bg-amber-400", text: "text-amber-300", label: "Warning" },
  failed: { dot: "bg-red-500", text: "text-red-300", label: "Failed" },
  none: { dot: "bg-slate-500", text: "text-slate-400", label: "Not checked yet" },
};

export function HealthRow(props: {
  cameraId: string;
  status: Status | null;
  checkedAt: string | null;
  note: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const l = look[props.status ?? "none"];

  return (
    <div className="mt-4 rounded-lg bg-white/[0.03] px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <span className={`h-2 w-2 rounded-full ${l.dot}`} />
          <span className={`font-medium ${l.text}`}>{l.label}</span>
          {props.checkedAt && (
            <span className="text-slate-500">
              · checked{" "}
              {new Date(props.checkedAt).toLocaleTimeString("en-IN", {
                timeZone: "Asia/Kolkata",
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const r = await checkHealthAction(props.cameraId);
              if (!r.ok) setError(r.error);
            })
          }
          className="rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/5 disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? "Checking… (~10 s)" : "Check now"}
        </button>
      </div>
      {props.note && <p className="mt-1.5 text-xs text-slate-400">{props.note}</p>}
      {error && <p className="mt-1.5 text-xs text-red-300">{error}</p>}
    </div>
  );
}
