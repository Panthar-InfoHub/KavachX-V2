// SOP rules: create / pause / resume / delete, and attaching them to a camera's AI descriptions.
// The database is the source of truth: the webhook ignores alerts for rules that are not "active",
// so VideoDB calls here are best-effort. Server-side only.
import { prisma } from "@/lib/prisma";
import * as vdb from "@/lib/videodb";
import { strictRule } from "@/lib/prompts";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";

export type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Our webhook address for VideoDB alerts. Needs APP_URL + WEBHOOK_TOKEN. */
export function webhookUrl(): string | null {
  const app = process.env.APP_URL;
  const token = process.env.WEBHOOK_TOKEN;
  if (!app || !token) return null;
  return `${app.replace(/\/$/, "")}/api/webhooks/videodb?token=${encodeURIComponent(token)}`;
}

function label(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "rule";
}

/**
 * Attach active rules of a camera to its current description index
 * (when the camera switches on, or after a fresh reconnect). Returns how many were attached.
 */
export async function attachRules(cameraId: string, streamId: string, descriptionId: string): Promise<number> {
  const callback = webhookUrl();
  if (!callback) return 0;

  // Rules made while the camera was on the new engine have no VideoDB event yet: create it now.
  const rules = await prisma.rule.findMany({ where: { cameraId, status: "active" } });
  let n = 0;
  for (const rule of rules) {
    if (!rule.videodbEventId) {
      rule.videodbEventId = await vdb.createEvent(rule.strictText, label(rule.textAsTyped));
      await prisma.rule.update({ where: { id: rule.id }, data: { videodbEventId: rule.videodbEventId } });
    }
    if (rule.attachedDescriptionId === descriptionId && rule.videodbAlertId) {
      // Already attached to this index — make sure it is enabled.
      await vdb.resumeRule(streamId, descriptionId, rule.videodbAlertId).catch(() => {});
      continue;
    }
    const alertId = await vdb.attachAlert(streamId, descriptionId, rule.videodbEventId!, callback);
    await prisma.rule.update({
      where: { id: rule.id },
      data: { videodbAlertId: alertId, attachedDescriptionId: descriptionId },
    });
    n++;
  }
  return n;
}

export async function createRule(input: {
  cameraId: string;
  text: string;
  cooldownMinutes: number;
}): Promise<Result> {
  const text = input.text.trim();
  if (text.length < 5) return { ok: false, error: "Please describe the rule in a few words." };
  if (text.length > 300) return { ok: false, error: "Rule is too long (max 300 characters)." };
  const cooldown = Math.min(Math.max(Math.round(input.cooldownMinutes || 2), 0), 120);

  const [cam, master] = await Promise.all([
    prisma.camera.findUnique({ where: { id: input.cameraId } }),
    getMasterEngine(),
  ]);
  if (!cam) return { ok: false, error: "Camera not found." };
  const classic = effectiveEngine(cam, master) === "VIDEODB";

  if (classic && !webhookUrl()) {
    return { ok: false, error: "APP_URL and WEBHOOK_TOKEN are not set, so alerts could not reach the app." };
  }

  const strict = strictRule(text);

  // Classic engine: the event (the strict wording) lives in VideoDB independently of any stream.
  // New engine: the watcher reads the rule from the app; no VideoDB call (made later if the camera
  // moves to the classic engine, see attachRules).
  let eventId: string | null = null;
  if (classic) {
    try {
      eventId = await vdb.createEvent(strict, label(text));
    } catch (e) {
      return { ok: false, error: `Kavach AI: ${(e as Error).message}` };
    }
  }

  await prisma.rule.create({
    data: {
      cameraId: cam.id,
      textAsTyped: text,
      strictText: strict,
      videodbEventId: eventId,
      cooldownMinutes: cooldown,
      status: "active",
    },
  });

  if (!classic) {
    return {
      ok: true,
      message: cam.isOn ? "Rule is active — alerts will appear on the Alerts page." : "Rule saved. It works while this camera's AI is on.",
    };
  }

  // If the camera already has a description index, attach now; otherwise it attaches at next switch-on.
  if (cam.videodbStreamId && cam.videodbDescriptionId) {
    try {
      await attachRules(cam.id, cam.videodbStreamId, cam.videodbDescriptionId);
    } catch (e) {
      return { ok: true, message: `Rule saved. It will attach when the camera's AI is next switched on (${(e as Error).message}).` };
    }
  }
  const live = cam.aiState === "on" || cam.aiState === "starting";
  return {
    ok: true,
    message: live ? "Rule is active — alerts will appear on the Alerts page." : "Rule saved. It works while this camera's AI is on.",
  };
}

export async function pauseRule(ruleId: string): Promise<Result> {
  const rule = await prisma.rule.findUniqueOrThrow({ where: { id: ruleId }, include: { camera: true } });
  await prisma.rule.update({ where: { id: rule.id }, data: { status: "paused" } });
  await disableInVideoDB(rule);
  return { ok: true };
}

export async function resumeRule(ruleId: string): Promise<Result> {
  const rule = await prisma.rule.findUniqueOrThrow({ where: { id: ruleId }, include: { camera: true } });
  await prisma.rule.update({ where: { id: rule.id }, data: { status: "active" } });
  const { videodbStreamId: s, videodbDescriptionId: d, aiState } = rule.camera;
  if (s && d && (aiState === "on" || aiState === "starting")) {
    try {
      await attachRules(rule.cameraId, s, d);
    } catch (e) {
      return { ok: true, message: `Resumed. Kavach AI will update at next switch-on (${(e as Error).message}).` };
    }
  }
  return { ok: true };
}

/** Delete = pause + hide (kept so old alerts still show their rule). */
export async function deleteRule(ruleId: string): Promise<Result> {
  const rule = await prisma.rule.findUniqueOrThrow({ where: { id: ruleId }, include: { camera: true } });
  await prisma.rule.update({ where: { id: rule.id }, data: { status: "hidden" } });
  await disableInVideoDB(rule);
  return { ok: true };
}

async function disableInVideoDB(rule: {
  videodbAlertId: string | null;
  attachedDescriptionId: string | null;
  camera: { videodbStreamId: string | null; videodbDescriptionId: string | null };
}) {
  const { videodbStreamId: s, videodbDescriptionId: d } = rule.camera;
  if (s && d && rule.videodbAlertId && rule.attachedDescriptionId === d) {
    await vdb.pauseRule(s, d, rule.videodbAlertId).catch(() => {});
  }
}
