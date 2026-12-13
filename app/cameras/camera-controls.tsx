"use client";

import { useEffect, useState, useTransition } from "react";
import { turnOnAction, turnOffAction, checkStartingAction } from "./actions";

type AiState = "off" | "starting" | "on" | "error";

const COST_PER_HOUR = 1;

export function CameraControls(props: {
  cameraId: string;
  aiState: AiState;
  aiError: string | null;
  onAt: string | null; // ISO time the current session started
}) {
  const { cameraId, aiState, onAt } = props;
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

  // Clock for the running time / cost.
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [running]);

  // While starting, ask the server every 10 s whether the first description has arrived.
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
    setMessage(running ? "Switching off…" : "Checking video and starting AI…");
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

  return (
    <div className="mt-4 border-t border-white/5 pt-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm">
          {running ? (
            <div className="flex gap-4">
              <span>
                <span className="text-slate-500">Running </span>
                <span className="font-mono text-slate-200">{formatDuration(elapsedMs)}</span>
              </span>
              <span>
                <span className="text-slate-500">Cost ≈ </span>
                <span className="font-mono text-slate-200">${cost.toFixed(2)}</span>
              </span>
            </div>
          ) : (
            <span className="text-slate-500">AI is off — no cost</span>
          )}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={shownOn}
          aria-label={shownOn ? "Turn AI off" : "Turn AI on"}
          onClick={toggle}
          disabled={pending}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-wait disabled:opacity-60 ${
            shownOn ? "bg-emerald-500" : "bg-slate-600"
          }`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
              shownOn ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {(pending || aiState === "starting" || message) && !shownError && (
        <p
          className={`mt-3 flex items-center gap-2 text-xs ${
            !pending && aiState === "on" ? "text-emerald-300" : "text-amber-300"
          }`}
        >
          {(pending || aiState === "starting") && (
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-300 border-t-transparent" />
          )}
          {message ?? (aiState === "starting" ? "Starting… waiting for the first AI description (up to 2 min)" : "")}
        </p>
      )}
      {shownError && (
        <p className="mt-3 rounded-md bg-red-500/10 px-3 py-2 text-xs text-red-300">{shownError}</p>
      )}
    </div>
  );
}

function formatDuration(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
