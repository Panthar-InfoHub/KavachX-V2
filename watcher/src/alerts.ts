// Alerts (Phase 5). Per camera: a rule hit in N analysed pictures in a row (default 2, at most
// HIT_WINDOW_S apart) and not in its cool-down → cut a clip from this VM's recording
// (15 s before the first hit … 15 s after), upload it to R2 under watcher/, tell the app.
// The app checks the cool-down again and ignores paused rules, so this side may be simple.
import type { CameraConfig } from "./app-api.ts";
import { appApi } from "./app-api.ts";
import { cutClip, istParts } from "./clips.ts";
import { putObject } from "./r2.ts";
import { settings } from "./settings.ts";
import { log } from "./log.ts";

type Rule = CameraConfig["rules"][number];
type Streak = { first: Date; last: Date; count: number; reason: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Tries fn up to `times` times, waiting `waitMs` between tries. */
async function retry<T>(times: number, waitMs: number, fn: () => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= times) throw e;
      await sleep(waitMs);
    }
  }
}

export class AlertTracker {
  private readonly streaks = new Map<string, Streak>();
  private readonly lastAlertAt = new Map<string, number>();
  private readonly cameraId: string;
  private readonly name: string;
  private readonly path: string;

  constructor(cameraId: string, name: string, mediamtxPath: string) {
    this.cameraId = cameraId;
    this.name = name;
    this.path = mediamtxPath;
  }

  /** A rule was hit, but not often enough yet for an alert: the next picture decides (smart guard). */
  waiting(rules: Rule[], now: Date): boolean {
    return rules.some((rule) => {
      const s = this.streaks.get(rule.id);
      return (
        !!s &&
        now.getTime() - s.last.getTime() <= settings.hitWindowS * 1000 &&
        now.getTime() - (this.lastAlertAt.get(rule.id) ?? 0) >= rule.cooldownMinutes * 60_000
      );
    });
  }

  /** Called after every AI answer with the rules it said match this picture. */
  onResult(rules: Rule[], hits: { ruleId: string; reason: string }[], at: Date) {
    const hitById = new Map(hits.map((h) => [h.ruleId, h.reason]));
    for (const rule of rules) {
      const reason = hitById.get(rule.id);
      if (reason === undefined) {
        this.streaks.delete(rule.id); // not hit in this picture: the run is broken
        continue;
      }
      const prev = this.streaks.get(rule.id);
      const s: Streak =
        prev && at.getTime() - prev.last.getTime() <= settings.hitWindowS * 1000
          ? { first: prev.first, last: at, count: prev.count + 1, reason }
          : { first: at, last: at, count: 1, reason };
      this.streaks.set(rule.id, s);
      if (s.count < settings.hitsInARow) continue;

      this.streaks.delete(rule.id);
      const since = Date.now() - (this.lastAlertAt.get(rule.id) ?? 0);
      if (since < rule.cooldownMinutes * 60_000) continue; // in cool-down
      this.lastAlertAt.set(rule.id, Date.now());
      void this.raise(rule, s).catch((e) =>
        log.error(this.name, `alert for "${rule.text}" failed: ${(e as Error).message.slice(0, 300)}`)
      );
    }
  }

  private async raise(rule: Rule, s: Streak) {
    const start = new Date(s.first.getTime() - settings.clipBeforeS * 1000);
    const end = new Date(s.first.getTime() + settings.clipAfterS * 1000);
    const seconds = settings.clipBeforeS + settings.clipAfterS;
    log.info(this.name, `RULE "${rule.text}" hit ${settings.hitsInARow}× in a row, making the clip`);

    // The recording must contain the clip's end before it can be cut.
    const waitMs = end.getTime() + 8_000 - Date.now();
    if (waitMs > 0) await sleep(waitMs);

    const mp4 = await retry(3, 5_000, () => cutClip(this.path, start, seconds));

    const { day, time } = istParts(s.first);
    const key = `watcher/${this.path}/${day}/${time}-${rule.id}.mp4`;
    await retry(3, 5_000, () => putObject(key, mp4, "video/mp4"));

    const reply = await retry(3, 5_000, () =>
      appApi.alert({
        cameraId: this.cameraId,
        ruleId: rule.id,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        reason: s.reason.slice(0, 1000) || rule.text,
        r2Key: key,
        bytes: mp4.byteLength,
      })
    );
    if (reply.alertId) log.info(this.name, `ALERT created (${(mp4.byteLength / 1e6).toFixed(1)} MB clip) · ${key}`);
    else log.info(this.name, `alert not created by the app: ${reply.ignored ?? "unknown"}`);
  }
}
