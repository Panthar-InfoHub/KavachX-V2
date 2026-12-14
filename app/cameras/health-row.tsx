"use client";

import { useState, useTransition } from "react";
import { button, dot } from "../ui";
import { checkHealthAction } from "./actions";

type Status = "healthy" | "warning" | "failed";

const look: Record<Status | "none", { dot: string; text: string; label: string }> = {
  healthy: { dot: dot.success, text: "text-success", label: "Healthy" },
  warning: { dot: dot.warning, text: "text-warning", label: "Warning" },
  failed: { dot: dot.danger, text: "text-danger", label: "Failed" },
  none: { dot: dot.neutral, text: "text-muted", label: "Not checked yet" },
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
    <div className="mt-6 rounded-card bg-sunken p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${l.dot}`} />
          <span className={`font-medium ${l.text}`}>{l.label}</span>
          {props.checkedAt && (
            <span className="text-subtle tabular">
              · checked{" "}
              {new Date(props.checkedAt).toLocaleTimeString("en-IN", {
                timeZone: "Asia/Kolkata",
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          )}
        </p>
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
          className={`${button.small} shrink-0 disabled:cursor-wait`}
        >
          {pending ? "Checking…" : "Check now"}
        </button>
      </div>
      {props.note && <p className="mt-2 text-xs text-muted">{props.note}</p>}
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
