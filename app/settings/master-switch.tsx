"use client";

import { useState, useTransition } from "react";
import { Check, Loader2 } from "lucide-react";
import { ErrorNote } from "../ui";
import { setMasterEngineAction } from "./actions";

type Engine = "VIDEODB" | "WATCHER";

const OPTIONS: { value: Engine; name: string; lines: string[] }[] = [
  {
    value: "VIDEODB",
    name: "Classic engine",
    lines: ["Watches video non-stop while On.", "About $1 per camera per hour; switches off after 2 hours."],
  },
  {
    value: "WATCHER",
    name: "New engine",
    lines: ["Looks at a picture every 10 s, only when something changed.", "A few cents per camera per hour; can stay on."],
  },
];

/** The master switch: which engine every camera set to "Follow Control Room" uses. */
export function MasterSwitch({ current }: { current: Engine }) {
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const shown = pending && target ? target : current;

  function pick(engine: Engine) {
    if (engine === current || pending) return;
    setTarget(engine);
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const r = await setMasterEngineAction(engine);
      if (r.ok) setMessage(r.message ?? null);
      else setError(r.error);
    });
  }

  return (
    <div>
      <div role="radiogroup" aria-label="AI engine for all cameras" className="grid gap-4 sm:grid-cols-2">
        {OPTIONS.map((o) => {
          const on = shown === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={pending}
              onClick={() => pick(o.value)}
              className={`flex flex-col justify-start rounded-inner border p-5 text-left transition-colors disabled:cursor-wait ${
                on ? "border-accent bg-accent-soft" : "border-line-strong bg-raised hover:border-subtle"
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-display text-base font-semibold text-fg">{o.name}</span>
                {on &&
                  (pending ? (
                    <Loader2 size={16} aria-hidden className="animate-spin text-accent-text" />
                  ) : (
                    <Check size={16} aria-hidden className="text-accent-text" />
                  ))}
              </span>
              {o.lines.map((l) => (
                <span key={l} className="mt-1 block text-xs text-muted">
                  {l}
                </span>
              ))}
            </button>
          );
        })}
      </div>
      {pending && (
        <p role="status" className="mt-4 text-xs text-muted">
          Changing engine and moving switched-on cameras over…
        </p>
      )}
      {message && !pending && (
        <p role="status" className="mt-4 text-xs text-success">
          {message}
        </p>
      )}
      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </div>
  );
}
