// Usage counts per camera since the last heartbeat, plus AI calls today (for the daily cap).
import type { UsageOut } from "./app-api.ts";

type Counts = Omit<UsageOut, "cameraId">;

const zero = (): Counts => ({ framesSeen: 0, framesSkipped: 0, aiCalls: 0, inputTokens: 0, outputTokens: 0, estCostUsd: 0, secondsOn: 0 });

const pending = new Map<string, Counts>();
const today = new Map<string, { day: string; calls: number }>();

function istDay(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

export const usage = {
  add(cameraId: string, c: Partial<Counts>) {
    const cur = pending.get(cameraId) ?? zero();
    for (const k of Object.keys(c) as (keyof Counts)[]) cur[k] += c[k] ?? 0;
    pending.set(cameraId, cur);
    if (c.aiCalls) {
      const t = usage.callsToday(cameraId);
      today.set(cameraId, { day: istDay(), calls: t + c.aiCalls });
    }
  },

  callsToday(cameraId: string): number {
    const t = today.get(cameraId);
    return t && t.day === istDay() ? t.calls : 0;
  },

  /** Takes everything counted so far (for the heartbeat), including zeros for the given cameras. */
  take(runningIds: string[]): UsageOut[] {
    const ids = new Set([...pending.keys(), ...runningIds]);
    const out = [...ids].map((cameraId) => ({ cameraId, ...(pending.get(cameraId) ?? zero()) }));
    pending.clear();
    return out;
  },

  /** Puts counts back after a failed heartbeat, so nothing is lost. */
  giveBack(list: UsageOut[]) {
    for (const { cameraId, ...c } of list) {
      const cur = pending.get(cameraId) ?? zero();
      for (const k of Object.keys(c) as (keyof Counts)[]) cur[k] += c[k];
      pending.set(cameraId, cur);
    }
  },
};
