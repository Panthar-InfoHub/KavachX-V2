// Calls to the Next.js app's worker API (/api/worker/*), with the WORKER_TOKEN.
import type { ProblemCode } from "./problem.ts";
import { settings } from "./settings.ts";

export type CameraConfig = {
  id: string;
  name: string;
  site: string;
  channel: number;
  mediamtxPath: string;
  isOn: boolean;
  instructions: string;
  rules: { id: string; text: string; strictText: string; cooldownMinutes: number }[];
};

export type WorkerConfig = {
  masterEngine: string;
  serverTime: string;
  /** Control Room → How often to look (seconds). Missing = an older app. */
  smart?: { on: boolean; big: number; small: number };
  cameras: CameraConfig[];
};

export type DescriptionOut = {
  cameraId: string;
  capturedAt: string;
  text: string;
  peopleCount: number | null;
  objects: string[];
  colours: string[];
  isNight: boolean;
  model: string;
  ruleHits?: { ruleId: string; reason: string }[];
  /** Meaning numbers for search (added just before sending). */
  embedding?: number[];
};

export type UsageOut = {
  cameraId: string;
  framesSeen: number;
  framesSkipped: number;
  aiCalls: number;
  inputTokens: number;
  outputTokens: number;
  estCostUsd: number;
  /** Seconds the camera was watched (pictures × picture interval). */
  secondsOn: number;
};

/** Sent every minute per camera: the counts + why the AI is not working (null = fine). */
export type HeartbeatOut = UsageOut & { problem?: ProblemCode | null };

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(settings.appUrl + path, {
    method,
    headers: {
      Authorization: `Bearer ${settings.workerToken}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → HTTP ${res.status} ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

export type AlertOut = {
  cameraId: string;
  ruleId: string;
  startTime: string;
  endTime: string;
  reason: string;
  r2Key: string;
  bytes: number;
};

export type AlertReply = { ok: true; alertId?: string; duplicate?: true; ignored?: string };

export const appApi = {
  config: () => call<WorkerConfig>("GET", "/api/worker/config"),
  descriptions: (descriptions: DescriptionOut[]) =>
    call<{ ok: true; saved: number; skipped: number }>("POST", "/api/worker/descriptions", { descriptions }),
  alert: (alert: AlertOut) => call<AlertReply>("POST", "/api/worker/alerts", alert),
  heartbeat: (cameras: HeartbeatOut[]) => call<{ ok: true }>("POST", "/api/worker/heartbeat", { cameras }),
};
