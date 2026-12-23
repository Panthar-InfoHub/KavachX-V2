"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { ErrorNote } from "../ui";
import { turnOnAction, turnOffAction, checkStartingAction } from "./actions";

type AiState = "off" | "starting" | "on" | "error";

const COST_PER_HOUR = 1;

export function CameraControls(props: {
  cameraId: string;
  /** VIDEODB = classic (cost per hour, timer); WATCHER = new engine (today's pictures and cost). */
  engine: "VIDEODB" | "WATCHER";
  aiState: AiState;
  aiError: string | null;
  onAt: string | null; // ISO time the current session started
  /** New engine only: today's numbers + everything since the camera first ran on it. */
  today: { pictures: number; skipped: number; costUsd: number; totalCostUsd: number; totalSeconds: number } | null;
}) {
  const { cameraId, aiState, onAt, engine } = props;
  const classic = engine === "VIDEODB";
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  // Which way the user just flipped the switch (shown until the server answers).
  const [target, setTarget] = useState<boolean | null>(null);

  // When the server state changes (e.g. the health check switched it off), drop old messages.
  const [lastState, setLastState] = useState(aiState);
  if (lastState !== aiState) {
    setLastState(aiState);
    setMessage(null);
    setError(null);
  }

  const running = aiState === "on" || aiState === "starting";
  const shownOn = pending && target !== null ? target : running;

  // Clock for the running time / cost (classic engine only).
  useEffect(() => {
    if (!running || !classic) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [running, classic]);

  // While starting, ask the server every 10 s whether the first description has arrived.
  // (Classic: checks the AI service. New engine: just re-reads the page.)
  useEffect(() => {
    if (aiState !== "starting") return;
    const t = setInterval(async () => {
      const r = await checkStartingAction(cameraId);
      if (!r.ok) setError(r.error);
      else if (r.message) setMessage(r.message);
    }, 10_000);
    return () => clearInterval(t);
  }, [aiState, cameraId]);

  function toggle() {
    setError(null);
    setTarget(!running);
    setMessage(running ? "Switching off…" : classic ? "Checking video and starting AI…" : "Checking video…");
    startTransition(async () => {
      const r = running ? await turnOffAction(cameraId) : await turnOnAction(cameraId);
      if (r.ok) setMessage(r.message ?? null);
      else {
        setMessage(null);
        setError(r.error);
      }
    });
  }

  const elapsedMs = running && onAt && now ? Math.max(0, now - new Date(onAt).getTime()) : 0;
  const cost = (elapsedMs / 3_600_000) * COST_PER_HOUR;
  const shownError = error ?? (aiState === "error" ? props.aiError : null);

  const busy = pending || aiState === "starting";

  return (
    <div className="mt-6 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 text-sm">
          {props.today ? (
            <dl className="flex flex-wrap gap-x-6 gap-y-2">
              <div>
                <dt className="text-xs text-subtle">Pictures today</dt>
                <dd className="text-fg tabular">
                  {props.today.pictures}
                  <span className="text-subtle"> · {props.today.skipped} skipped</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-subtle">Cost today</dt>
                <dd className="text-fg tabular">${props.today.costUsd.toFixed(2)}</dd>
              </div>
              <div>
                <dt className="text-xs text-subtle">Total</dt>
                <dd className="text-fg tabular">
                  ${props.today.totalCostUsd.toFixed(2)}
                  <span className="text-subtle"> · {formatHours(props.today.totalSeconds)}</span>
                </dd>
              </div>
            </dl>
          ) : running ? (
            <dl className="flex gap-6">
              <div>
                <dt className="text-xs text-subtle">Running</dt>
                <dd className="text-fg tabular">{formatDuration(elapsedMs)}</dd>
              </div>
              <div>
                <dt className="text-xs text-subtle">Cost so far</dt>
                <dd className="text-fg tabular">${cost.toFixed(2)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-subtle">AI is off — no cost</p>
          )}
        </div>

        {/* The camera's primary control. */}
        <div className="flex shrink-0 items-center gap-3">
          <span aria-hidden className="text-sm font-medium text-fg">AI</span>
          <button
            type="button"
            role="switch"
            aria-checked={shownOn}
            aria-label={shownOn ? "Turn AI off" : "Turn AI on"}
            onClick={toggle}
            disabled={pending}
            className={`relative inline-flex h-6 w-12 items-center rounded-full border transition-colors focus-visible:outline-offset-4 disabled:cursor-wait disabled:opacity-60 ${
              shownOn
                ? "border-accent bg-accent hover:bg-accent-hover"
                : "border-line-strong bg-sunken hover:border-subtle"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full shadow-card transition-transform ${
                shownOn ? "translate-x-6 bg-on-accent" : "translate-x-1 bg-subtle"
              }`}
            />
          </button>
        </div>
      </div>

      {(busy || message) && !shownError && (
        <p role="status" className={`mt-4 flex items-center gap-2 text-xs ${!busy && aiState === "on" ? "text-success" : "text-muted"}`}>
          {busy && <Loader2 size={12} aria-hidden className="shrink-0 animate-spin" />}
          {message ?? (aiState === "starting" ? "Starting… waiting for the first AI description (up to 2 min)" : "")}
        </p>
      )}
      {shownError && (
        <div className="mt-4">
          <ErrorNote>{shownError}</ErrorNote>
        </div>
      )}
    </div>
  );
}

/** Time watched: "45 min", "2.5 h", "21 h". */
function formatHours(seconds: number) {
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const h = seconds / 3600;
  return `${h < 10 ? h.toFixed(1) : Math.round(h)} h`;
}

function formatDuration(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
