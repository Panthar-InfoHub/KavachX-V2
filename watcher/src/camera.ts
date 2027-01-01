// One camera: pictures from ffmpeg → motion check → AI → description queued for the app,
// and rule hits → alerts with clips (alerts.ts).
import type { CameraConfig, DescriptionOut } from "./app-api.ts";
import type { VisionProvider } from "./ai/types.ts";
import { FrameSource } from "./frames.ts";
import { AlertTracker } from "./alerts.ts";
import { bikeContact } from "./bike.ts";
import { changedShare, thumb } from "./motion.ts";
import { settings } from "./settings.ts";
import { whySend } from "./smart.ts";
import { usage } from "./usage.ts";
import { log } from "./log.ts";
import { classify, ProblemTracker, type ProblemCode } from "./problem.ts";

/** No picture for this long (ffmpeg restarts itself after ~50 s) = the app is told. */
const NO_PICTURE_MS = 2 * 60_000;

export class CameraWorker {
  private cfg: CameraConfig;
  private readonly source: FrameSource;
  private readonly alerts: AlertTracker;
  private readonly ai: VisionProvider;
  private readonly send: (d: DescriptionOut) => void;
  private busy = false;
  private lastSentThumb: Buffer | null = null;
  private lastSentAt = 0;
  /** The last picture showed someone at a bike: the next one confirms it. */
  private bikeLook = false;
  private capWarned = false;
  private readonly problems = new ProblemTracker();
  private lastPictureAt = Date.now();

  constructor(cfg: CameraConfig, ai: VisionProvider, send: (d: DescriptionOut) => void) {
    this.cfg = cfg;
    this.ai = ai;
    this.send = send;
    this.alerts = new AlertTracker(cfg.id, cfg.name, cfg.mediamtxPath);
    this.source = new FrameSource(cfg.name, cfg.mediamtxPath, (jpeg, at) => void this.onFrame(jpeg, at));
  }

  get id() {
    return this.cfg.id;
  }
  get path() {
    return this.cfg.mediamtxPath;
  }

  /** Why this camera gets no descriptions right now (null = all fine). */
  get problem(): ProblemCode | null {
    return Date.now() - this.lastPictureAt > NO_PICTURE_MS ? "no_pictures" : this.problems.current;
  }

  start() {
    log.info(this.cfg.name, `watching ${this.cfg.mediamtxPath} with ${this.cfg.rules.length} rule(s)${settings.dryRun ? " (DRY RUN, no AI)" : ""}`);
    this.source.start();
  }

  stop() {
    this.source.stop();
    log.info(this.cfg.name, "stopped");
  }

  /** New instructions or rules from the app (no restart needed). */
  update(cfg: CameraConfig) {
    const rulesChanged = cfg.rules.map((r) => r.id).join() !== this.cfg.rules.map((r) => r.id).join();
    if (rulesChanged) log.info(cfg.name, `rules now: ${cfg.rules.length}`);
    this.cfg = cfg;
  }

  private async onFrame(jpeg: Buffer, at: Date) {
    const now = Date.now();
    this.lastPictureAt = now;
    usage.add(this.cfg.id, { framesSeen: 1, secondsOn: settings.frameIntervalS });
    if (this.busy) {
      usage.add(this.cfg.id, { framesSkipped: 1 }); // still waiting for the last AI answer
      return;
    }
    this.busy = true;
    try {
      const small = await thumb(jpeg);
      const share = this.lastSentThumb ? changedShare(small, this.lastSentThumb) : 1;
      const why = whySend(
        { share, sinceS: (now - this.lastSentAt) / 1000, secondLook: this.bikeLook || this.alerts.waiting(this.cfg.rules, at) },
        settings.smart,
        { minShare: settings.motionMinChanged, forceS: settings.forceSendMinutes * 60, frameS: settings.frameIntervalS }
      );
      if (!why) {
        usage.add(this.cfg.id, { framesSkipped: 1 });
        return;
      }
      if (usage.callsToday(this.cfg.id) >= settings.dailyCapPerCamera) {
        usage.add(this.cfg.id, { framesSkipped: 1 });
        if (!this.capWarned) log.warn(this.cfg.name, `daily cap of ${settings.dailyCapPerCamera} AI calls reached, AI paused until midnight (IST)`);
        this.capWarned = true;
        this.problems.failed("daily_limit");
        return;
      }
      this.capWarned = false;

      if (settings.dryRun) {
        log.info(this.cfg.name, `would send to AI (${why})`);
        this.lastSentThumb = small;
        this.lastSentAt = now;
        return;
      }

      const rules = this.cfg.rules;
      const r = await this.ai.describe({ jpeg, instructions: this.cfg.instructions, rules: rules.map((x) => x.text) });
      this.problems.ok();
      this.bikeLook = !this.bikeLook && bikeContact(r.scene.description);
      // Only after a good answer: a failed call is simply tried again with the next picture.
      this.lastSentThumb = small;
      this.lastSentAt = now;
      usage.add(this.cfg.id, { aiCalls: 1, inputTokens: r.inputTokens, outputTokens: r.outputTokens, estCostUsd: r.costUsd });

      const hits = r.scene.rule_hits
        .filter((h) => h.rule >= 1 && h.rule <= rules.length)
        .map((h) => ({ ruleId: rules[h.rule - 1].id, reason: h.reason.slice(0, 500) }));

      this.send({
        cameraId: this.cfg.id,
        capturedAt: at.toISOString(),
        text: r.scene.description.slice(0, 2000),
        peopleCount: r.scene.people_count,
        objects: r.scene.notable_objects.slice(0, 30).map((s) => s.slice(0, 60)).filter(Boolean),
        colours: r.scene.colours.slice(0, 30).map((s) => s.slice(0, 60)).filter(Boolean),
        isNight: r.scene.is_night,
        model: r.model,
        ruleHits: hits.length ? hits : undefined,
      });
      this.alerts.onResult(rules, hits, at);

      log.info(
        this.cfg.name,
        `${why} → ${r.scene.people_count} people${r.model.startsWith("gpt") ? ` (${r.model}, $${r.costUsd.toFixed(6)})` : ""}${hits.length ? `, RULE HIT ${hits.length}` : ""} · ` +
          `${r.ms} ms, ${r.inputTokens}/${r.outputTokens} tokens · "${r.scene.description.slice(0, 160)}"`
      );
    } catch (e) {
      const code = classify(e);
      this.problems.failed(code);
      log.error(this.cfg.name, `AI call failed (${code}): ${(e as Error).message.slice(0, 300)}`);
    } finally {
      this.busy = false;
    }
  }
}
