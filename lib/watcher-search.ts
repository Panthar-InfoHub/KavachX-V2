// Search over our own AI descriptions (new engine, Phase 7). Server-side only.
// Question → meaning numbers (on the VM) → nearest descriptions in Neon (pgvector, cosine) within the
// camera/time filter → descriptions close in time grouped into one "moment".
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import { embedOnVm } from "@/lib/vm-worker";
import { vectorLiteral } from "@/lib/worker";

export interface Moment {
  cameraId: string;
  cameraName: string;
  start: number; // unix seconds (first matching picture)
  end: number; // unix seconds (last matching picture)
  text: string; // best-matching description in the moment
  score: number; // 0–1, higher = closer in meaning
  bestAt: number; // unix seconds of the best-matching picture (the clip is cut around it)
}

/** Nearest descriptions fetched before grouping (the Search page asks for more). */
const NEAREST = 60;
/** Matching pictures at most this far apart belong to the same moment (smart watching: a picture about every 60 s). */
const SAME_MOMENT_S = 75;
/** Below this closeness a description is not shown at all. gemini-embedding-2 scores good matches
 *  only ~0.4–0.55 (measured 22 Dec), so the cut-off is low and the ranking does the work. */
const MIN_SCORE = 0.3;

type Row = { cameraId: string; capturedAt: Date; text: string; score: number };

export async function searchDescriptions(opts: {
  q: string;
  cameraIds: string[];
  from?: Date | null;
  to?: Date | null;
  nearest?: number;
}): Promise<Moment[]> {
  if (!opts.cameraIds.length) return [];
  const [[vector], cameras] = await Promise.all([
    embedOnVm([opts.q]),
    prisma.camera.findMany({ where: { id: { in: opts.cameraIds } }, select: { id: true, name: true } }),
  ]);
  const q = vectorLiteral(vector);
  const from = opts.from ?? new Date(0);
  const to = opts.to ?? new Date(Date.now() + 86_400_000);

  const rows = await prisma.$queryRaw<Row[]>`
    SELECT "cameraId", "capturedAt", "text", 1 - ("embedding" <=> ${q}::halfvec) AS score
    FROM "Description"
    WHERE "embedding" IS NOT NULL
      AND "cameraId" IN (${Prisma.join(opts.cameraIds)})
      AND "capturedAt" BETWEEN ${from} AND ${to}
    ORDER BY "embedding" <=> ${q}::halfvec
    LIMIT ${opts.nearest ?? NEAREST}`;

  const names = new Map(cameras.map((c) => [c.id, c.name]));
  const hits = rows.filter((r) => Number(r.score) >= MIN_SCORE).sort((a, b) => +a.capturedAt - +b.capturedAt);

  // Group pictures of the same camera close in time into one moment.
  const moments: Moment[] = [];
  for (const h of hits) {
    const t = h.capturedAt.getTime() / 1000;
    const score = Number(h.score);
    const last = moments.findLast((m) => m.cameraId === h.cameraId);
    if (last && t - last.end <= SAME_MOMENT_S) {
      last.end = t;
      if (score > last.score) {
        last.score = score;
        last.text = h.text;
        last.bestAt = t;
      }
    } else {
      moments.push({ cameraId: h.cameraId, cameraName: names.get(h.cameraId) ?? "Camera", start: t, end: t, text: h.text, score, bestAt: t });
    }
  }
  return moments.sort((a, b) => b.score - a.score);
}
