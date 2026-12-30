"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { BIG_CHOICES, monthlyRupees, SMALL_CHOICES, type SmartWatching } from "@/lib/smart-options";
import { ErrorNote } from "../ui";
import { setSmartWatchingAction } from "./actions";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Smart watching on or off, and how often to look. Every choice is saved at once. */
export function SmartWatchingControls({ current }: { current: SmartWatching }) {
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<SmartWatching | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const shown = pending && target ? target : current;

  function save(next: SmartWatching) {
    if (pending) return;
    setTarget(next);
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const r = await setSmartWatchingAction(next);
      if (r.ok) setSaved(true);
      else setError(r.error);
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <span id="smart-switch" className="text-sm font-medium text-fg">
          Smart watching
        </span>
        <span className="flex items-center gap-3">
          {pending && <Loader2 size={16} aria-hidden className="animate-spin text-muted" />}
          <span className="text-xs text-muted">{shown.on ? "On" : "Off"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={shown.on}
            aria-labelledby="smart-switch"
            disabled={pending}
            onClick={() => save({ ...shown, on: !shown.on })}
            className={`relative h-6 w-11 rounded-full border transition-colors after:absolute after:-inset-2.5 disabled:cursor-wait ${
              shown.on ? "border-accent bg-accent" : "border-line-strong bg-sunken hover:border-subtle"
            }`}
          >
            <span
              aria-hidden
              className={`absolute left-0.5 top-1/2 size-4 -translate-y-1/2 rounded-full transition-transform ${
                shown.on ? "translate-x-5 bg-on-accent" : "bg-subtle"
              }`}
            />
          </button>
        </span>
      </div>

      {shown.on ? (
        <>
          <Choices
            name="When a lot is moving"
            hint="People walking in, a bike being moved."
            choices={BIG_CHOICES}
            value={shown.big}
            costOf={(big) => monthlyRupees({ on: true, big, small: Math.max(big, shown.small) })}
            pending={pending}
            // Never slower for big changes than for small ones.
            onPick={(big) => save({ ...shown, big, small: Math.max(big, shown.small) })}
          />
          <Choices
            name="When only a little is moving"
            hint="Someone writing at a desk."
            choices={SMALL_CHOICES}
            value={shown.small}
            costOf={(small) => monthlyRupees({ on: true, big: Math.min(shown.big, small), small })}
            pending={pending}
            onPick={(small) => save({ ...shown, small, big: Math.min(shown.big, small) })}
          />
          {(shown.small === 120 || shown.big === 60) && (
            <p className="text-xs text-warning">Short moments are easily missed at this speed, so search and reports know less.</p>
          )}
        </>
      ) : (
        <p className="text-sm text-muted">Every picture with a change is looked at, up to one every 10 seconds. This costs the most.</p>
      )}

      <p className="border-t border-line pt-4 text-sm text-fg">
        About <strong className="font-semibold">{rupees(monthlyRupees(shown))}</strong> a month for each camera
        <span className="mt-1 block text-xs text-muted">Estimate for a busy camera that is on all day. A quiet one costs less.</span>
      </p>

      <p role="status" className="text-xs text-success empty:hidden">
        {saved && !pending ? "Saved. The cameras follow in about a minute." : ""}
      </p>
      {error && !pending && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}

function Choices(props: {
  name: string;
  hint: string;
  choices: readonly number[];
  value: number;
  costOf: (seconds: number) => number;
  pending: boolean;
  onPick: (seconds: number) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-fg">{props.name}</legend>
      <p className="mt-1 text-xs text-muted">{props.hint} Look every:</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {props.choices.map((s) => {
          const on = s === props.value;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              disabled={props.pending}
              onClick={() => !on && props.onPick(s)}
              className={`rounded-inner border px-3 py-2.5 text-left transition-colors disabled:cursor-wait ${
                on ? "border-accent bg-accent-soft" : "border-line-strong bg-raised hover:border-subtle"
              }`}
            >
              <span className="block text-sm font-medium text-fg">{s} seconds</span>
              <span className="mt-0.5 block text-xs text-muted">{rupees(props.costOf(s))} a month</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
