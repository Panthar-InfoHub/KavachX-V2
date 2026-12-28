"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { ErrorNote, label } from "../ui";
import { changeEngineAction } from "./actions";

type Choice = "FOLLOW" | "VIDEODB" | "WATCHER";
const NAME = { VIDEODB: "Classic", WATCHER: "New" } as const;

/** Per-camera engine: follow the master switch (Control Room), or always Classic / always New. */
export function EngineSelect(props: { cameraId: string; choice: Choice; master: "VIDEODB" | "WATCHER" }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const id = `engine-${props.cameraId}`;

  return (
    <div>
      <label htmlFor={id} className={label}>
        AI engine
      </label>
      <div className="flex items-center gap-3">
        <select
          id={id}
          defaultValue={props.choice}
          disabled={pending}
          onChange={(e) => {
            const choice = e.target.value as Choice;
            setError(null);
            setMessage(null);
            startTransition(async () => {
              const r = await changeEngineAction(props.cameraId, choice);
              if (r.ok) setMessage(r.message ?? null);
              else setError(r.error);
            });
          }}
          className="h-10 min-w-0 max-w-full pointer-coarse:h-11 pointer-coarse:text-sm rounded-button border border-line-strong bg-raised px-2 text-xs text-fg hover:border-subtle disabled:opacity-50"
        >
          <option value="FOLLOW">Follow Control Room ({NAME[props.master]})</option>
          <option value="VIDEODB">Classic</option>
          <option value="WATCHER">New</option>
        </select>
        {pending && <Loader2 size={12} aria-label="Changing engine" className="animate-spin text-muted" />}
      </div>
      {message && <p className="mt-2 text-xs text-muted">{message}</p>}
      {error && (
        <div className="mt-2">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </div>
  );
}
