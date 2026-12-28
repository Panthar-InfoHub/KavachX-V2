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
  today: { costUsd: number; totalCostUsd: number; totalSeconds: number } | null;
  /** Camera name and place (left of the switch). */
  heading: React.ReactNode;
  /** "AI on / Starting / Error / AI off". */
  status: React.ReactNode;
  /** What the camera sees. */
  children: React.ReactNode;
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
    <>
      <div className="flex items-start justify-between gap-4">
        {props.heading}
        {/* The camera's primary control. */}
        <div className="flex shrink-0 items-center gap-3">
          {props.status}
          <button
            type="button"
            role="switch"
            aria-checked={shownOn}
            aria-label={shownOn ? "Turn AI off" : "Turn AI on"}
            onClick={toggle}
            disabled={pending}
            className={`relative inline-flex h-7 w-13 before:absolute before:-inset-3 before:content-[''] items-center rounded-full border transition-colors focus-visible:outline-offset-4 disabled:cursor-wait disabled:opacity-60 ${
              shownOn
                ? "border-accent bg-accent hover:bg-accent-hover"
                : "border-line-strong bg-sunken hover:border-subtle"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full transition-transform ${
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

      {props.children}

      {props.today ? (
        <dl className="mt-6 grid grid-cols-3 gap-2">
          <Fact name="Cost today">${props.today.costUsd.toFixed(2)}</Fact>
          <Fact name="Total cost">${props.today.totalCostUsd.toFixed(2)}</Fact>
          <Fact name="Watched">{formatHours(props.today.totalSeconds)}</Fact>
        </dl>
      ) : running ? (
        <dl className="mt-6 grid grid-cols-2 gap-2">
          <Fact name="Running">{formatDuration(elapsedMs)}</Fact>
          <Fact name="Cost so far">${cost.toFixed(2)}</Fact>
        </dl>
      ) : (
        <p className="mt-6 text-sm text-subtle">No cost while the AI is off</p>
      )}
    </>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse justify-end rounded-inner bg-sunken px-3 py-3 sm:px-4">
      <dt className="text-xs text-muted">{name}</dt>
      <dd className="font-display text-lg font-semibold text-fg tabular">{children}</dd>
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
