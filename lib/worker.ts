// The worker API: what the watcher on the VM reads and sends (routes in app/api/worker/*).
// Every route needs header  Authorization: Bearer <WORKER_TOKEN>.
// Database HTTP mode: no $transaction / upsert / nested writes (see lib/prisma.ts).
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { secretMatches } from "@/lib/secret";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { getSmartWatching } from "@/lib/smart-watching";
import { isProblemCode, isWatcherError, toAiError } from "@/lib/problems";
import { Prisma } from "@/lib/generated/prisma/client";

/** Watcher clips are deleted from R2 after this many days (R2 lifecycle rule on watcher/). */
export const WATCHER_CLIP_DAYS = 30;
/** Meaning numbers per description (gemini-embedding-2 at 768, stored as halfvec(768)). */
export const EMBEDDING_DIMS = 768;

/** pgvector text form of a vector: '[0.1,0.2,…]'. */
export function vectorLiteral(v: number[]): string {
  return `[${v.map((x) => (Number.isFinite(x) ? x : 0)).join(",")}]`;
}

// ---------- auth ----------

/** null when the request carries the right token, else a 401 reply to return. */
export function denyUnlessWorker(request: Request): NextResponse | null {
  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  if (secretMatches(token, "WORKER_TOKEN")) return null;
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

/** Reads and checks a JSON body. Returns the data, or a 400 reply. */
export async function readBody<T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<{ data: T } | { reply: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { reply: NextResponse.json({ error: "body must be JSON" }, { status: 400 }) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      reply: NextResponse.json({ error: "invalid body", issues: z.treeifyError(parsed.error) }, { status: 400 }),
    };
  }
  return { data: parsed.data };
}

// ---------- GET /api/worker/config ----------

/** Cameras the watcher should handle (effective engine WATCHER), with their active rules. */
export async function workerConfig() {
  const [master, smart, cameras] = await Promise.all([
    getMasterEngine(),
    getSmartWatching(),
    prisma.camera.findMany({
      orderBy: { name: "asc" },
      relationLoadStrategy: "join",
      include: { rules: { where: { status: "active" }, orderBy: { createdAt: "asc" } } },
    }),
  ]);
  return {
    masterEngine: master,
    smart,
    serverTime: new Date().toISOString(),
    cameras: cameras
      .filter((c) => effectiveEngine(c, master) === "WATCHER")
      .map((c) => ({
        id: c.id,
        name: c.name,
        site: c.site,
        channel: c.channel,
        mediamtxPath: c.mediamtxPath,
        isOn: c.isOn,
        instructions: c.aiInstructions,
        rules: c.rules.map((r) => ({
          id: r.id,
          text: r.textAsTyped,
          strictText: r.strictText,
          cooldownMinutes: r.cooldownMinutes,
        })),
      })),
  };
}

// ---------- POST /api/worker/descriptions ----------

const isoTime = z.iso.datetime({ offset: true });
const shortList = z.array(z.string().trim().min(1).max(60)).max(30).default([]);

export const descriptionsBody = z.object({
  descriptions: z
    .array(
      z.object({
        cameraId: z.string().min(1).max(40),
        capturedAt: isoTime,
        text: z.string().trim().min(1).max(2000),
        peopleCount: z.number().int().min(0).max(500).nullable().optional(),
        objects: shortList,
        colours: shortList,
        isNight: z.boolean().default(false),
        model: z.string().min(1).max(80),
        ruleHits: z
          .array(z.object({ ruleId: z.string().min(1).max(40), reason: z.string().max(500) }))
          .max(20)
          .optional(),
        /** Meaning numbers for search (made by the watcher); optional, filled later if missing. */
        embedding: z.array(z.number()).length(EMBEDDING_DIMS).optional(),
      })
    )
    .min(1)
    .max(200),
});

/** Saves a batch in one insert. Rows for unknown cameras are skipped (so one bad row can't sink the batch). */
export async function saveDescriptions(body: z.infer<typeof descriptionsBody>) {
  const ids = [...new Set(body.descriptions.map((d) => d.cameraId))];
  const known = new Set(
    (await prisma.camera.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((c) => c.id)
  );
  const kept = body.descriptions.filter((d) => known.has(d.cameraId)).map((d) => ({ d, id: randomUUID() }));
  const rows = kept.map(({ d, id }) => ({
      id,
      cameraId: d.cameraId,
      capturedAt: new Date(d.capturedAt),
      text: d.text,
      peopleCount: d.peopleCount ?? null,
      objects: d.objects,
      colours: d.colours,
      isNight: d.isNight,
      model: d.model,
      ruleHits: d.ruleHits?.length ? (d.ruleHits as Prisma.InputJsonValue) : undefined,
    }));
  if (rows.length) await prisma.description.createMany({ data: rows });

  // The embedding column is pgvector (not in the Prisma client): one UPDATE for the whole batch.
  const withVectors = kept.filter(({ d }) => d.embedding);
  if (withVectors.length) {
    const values = Prisma.join(withVectors.map(({ d, id }) => Prisma.sql`(${id}, ${vectorLiteral(d.embedding!)})`));
    await prisma.$executeRaw`UPDATE "Description" AS t SET "embedding" = v.e::halfvec FROM (VALUES ${values}) AS v(id, e) WHERE t."id" = v.id`;
  }
  return { saved: rows.length, skipped: body.descriptions.length - rows.length, embedded: withVectors.length };
}

// ---------- POST /api/worker/alerts ----------

export const alertBody = z
  .object({
    cameraId: z.string().min(1).max(40),
    ruleId: z.string().min(1).max(40),
    startTime: isoTime,
    endTime: isoTime,
    reason: z.string().trim().min(1).max(1000),
    confidence: z.number().min(0).max(1).nullable().optional(),
    /** File already uploaded to R2 by the watcher, e.g. watcher/kavach-site2/ch8/2026-12-18/165210-<rule>.mp4 */
    r2Key: z
      .string()
      .max(300)
      .regex(/^watcher\/[A-Za-z0-9._\/-]+\.mp4$/, "must be watcher/….mp4"),
    bytes: z.number().int().positive(),
  })
  .refine((a) => new Date(a.endTime) >= new Date(a.startTime), { message: "endTime before startTime" });

export type AlertResult =
  | { ok: true; alertId: string; duplicate?: true }
  | { ok: true; ignored: string }
  | { ok: false; status: number; error: string };

/**
 * Creates the clip row (expires after 30 days) and the alert (source WATCHER).
 * Same rules as the VideoDB webhook: only active rules, and one alert per rule per cool-down.
 * Sending the same clip twice (a retry) returns the first alert.
 */
export async function createWatcherAlert(a: z.infer<typeof alertBody>): Promise<AlertResult> {
  const [rule, existingClip] = await Promise.all([
    prisma.rule.findUnique({ where: { id: a.ruleId } }),
    prisma.storedClip.findUnique({ where: { key: a.r2Key }, include: { alerts: { select: { id: true, ruleId: true } } } }),
  ]);
  if (!rule || rule.cameraId !== a.cameraId) return { ok: false, status: 400, error: "unknown rule for this camera" };

  const retry = existingClip?.alerts.find((x) => x.ruleId === rule.id);
  if (retry) return { ok: true, alertId: retry.id, duplicate: true };

  // Answered with 200 so the watcher doesn't retry these.
  if (rule.status !== "active") return { ok: true, ignored: `rule ${rule.status}` };

  const start = new Date(a.startTime);
  const end = new Date(a.endTime);
  if (rule.cooldownMinutes > 0) {
    const recent = await prisma.alert.findFirst({
      where: { ruleId: rule.id, startTime: { gt: new Date(start.getTime() - rule.cooldownMinutes * 60_000) } },
      select: { id: true },
    });
    if (recent) return { ok: true, ignored: "cool-down" };
  }

  const clip = existingClip ?? (await saveClipRow(a.cameraId, a.r2Key, a.bytes, start, end));

  const alert = await prisma.alert.create({
    data: {
      type: "SOP",
      source: "WATCHER",
      ruleId: rule.id,
      cameraId: a.cameraId,
      startTime: start,
      endTime: end,
      confidence: a.confidence ?? null,
      reason: a.reason,
      storedClipId: clip.id,
    },
  });
  return { ok: true, alertId: alert.id };
}

async function saveClipRow(cameraId: string, key: string, bytes: number, start: Date, end: Date) {
  const streamId = `watcher:${cameraId}`;
  const startS = Math.floor(start.getTime() / 1000);
  const endS = Math.ceil(end.getTime() / 1000);
  try {
    return await prisma.storedClip.create({
      data: {
        key,
        streamId,
        startS,
        endS,
        bytes,
        source: "watcher",
        expiresAt: new Date(Date.now() + WATCHER_CLIP_DAYS * 86_400_000),
      },
    });
  } catch {
    // Same camera + time window already saved (e.g. two rules hit together): share that file.
    return prisma.storedClip.findUniqueOrThrow({
      where: { streamId_startS_endS: { streamId, startS, endS } },
    });
  }
}

// ---------- POST /api/worker/heartbeat ----------

const count = z.number().int().min(0).max(10_000_000).default(0);

export const heartbeatBody = z.object({
  /** Counts since the previous heartbeat (added to today's totals). */
  cameras: z
    .array(
      z.object({
        cameraId: z.string().min(1).max(40),
        framesSeen: count,
        framesSkipped: count,
        aiCalls: count,
        inputTokens: count,
        outputTokens: count,
        estCostUsd: z.number().min(0).max(1000).default(0),
        /** Seconds the camera was actually watched since the last heartbeat. */
        secondsOn: count,
        /** Why the AI is not working on this camera; null = fine; missing = an older watcher. */
        problem: z.string().max(40).nullable().optional(),
      })
    )
    .max(100),
});

/** Today's date in India (IST) as a date-only value. */
export function istToday(now = new Date()): Date {
  const ymd = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  return new Date(`${ymd}T00:00:00Z`);
}

/** Marks the cameras as seen and adds the counts to today's AiUsage rows. */
export async function recordHeartbeat(body: z.infer<typeof heartbeatBody>) {
  const now = new Date();
  const ids = [...new Set(body.cameras.map((c) => c.cameraId))];
  if (!ids.length) return { cameras: 0 };

  const { count: seen } = await prisma.camera.updateMany({
    where: { id: { in: ids } },
    data: { watcherLastSeenAt: now },
  });

  const date = istToday(now);
  const rows = await prisma.camera.findMany({ where: { id: { in: ids } }, select: { id: true, aiError: true } });
  const known = new Set(rows.map((c) => c.id));
  await Promise.all(rows.map((row) => saveProblem(row, body.cameras.find((c) => c.cameraId === row.id)?.problem)));
  await Promise.all(
    body.cameras
      .filter((c) => known.has(c.cameraId))
      .filter((c) => c.framesSeen || c.framesSkipped || c.aiCalls || c.inputTokens || c.outputTokens || c.estCostUsd || c.secondsOn)
      .map((c) => addUsage(c, date))
  );
  return { cameras: seen };
}

/** Keeps the reported problem on the camera; written only when it changes. */
async function saveProblem(row: { id: string; aiError: string | null }, problem: string | null | undefined) {
  if (problem === undefined) return;
  if (problem !== null && !isProblemCode(problem)) return; // a newer watcher with a code we don't know
  const next = toAiError(problem);
  if (next === row.aiError || (next === null && !isWatcherError(row.aiError))) return;
  await prisma.camera.update({ where: { id: row.id }, data: { aiError: next } });
}

async function addUsage(c: z.infer<typeof heartbeatBody>["cameras"][number], date: Date) {
  const where = { cameraId_date: { cameraId: c.cameraId, date } };
  const inc = {
    framesSeen: { increment: c.framesSeen },
    framesSkipped: { increment: c.framesSkipped },
    aiCalls: { increment: c.aiCalls },
    inputTokens: { increment: c.inputTokens },
    outputTokens: { increment: c.outputTokens },
    estCostUsd: { increment: c.estCostUsd },
    secondsOn: { increment: c.secondsOn },
  };
  if (await prisma.aiUsage.findUnique({ where, select: { id: true } })) {
    await prisma.aiUsage.update({ where, data: inc });
    return;
  }
  try {
    await prisma.aiUsage.create({
      data: {
        cameraId: c.cameraId,
        date,
        framesSeen: c.framesSeen,
        framesSkipped: c.framesSkipped,
        aiCalls: c.aiCalls,
        inputTokens: c.inputTokens,
        outputTokens: c.outputTokens,
        estCostUsd: c.estCostUsd,
        secondsOn: c.secondsOn,
      },
    });
  } catch {
    // Created by a parallel request in the meantime: add to it instead.
    await prisma.aiUsage.update({ where, data: inc });
  }
}
