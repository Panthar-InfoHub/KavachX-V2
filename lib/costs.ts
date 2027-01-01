// What the AI cost on each camera, day by day (New engine). The day's cost comes from AiUsage; which AI read
// the pictures comes from the notes, which keep the name of their model.
import { prisma } from "@/lib/prisma";
import { dayKey } from "@/lib/when";

/** Rupees per dollar (30 Dec 2026). The AI companies charge in dollars. */
const RUPEES_PER_USD = 92.4;
export const COST_DAYS = 14;

/** 1 = Google, 2 = OpenAI. The names are not shown in the app: clients can open it too. */
export type Ai = 1 | 2;
export const AI_NAMES: Record<Ai, string> = { 1: "AI 1", 2: "AI 2" };
const aiOf = (model: string): Ai => (model.startsWith("gpt") ? 2 : 1);

/** part = both AIs worked that day and only one is asked for: its share is worked out from its pictures. */
export type CostDay = { day: string; rupees: number; pictures: number; hours: number; ais: Ai[]; part: boolean };

/** One day of one camera, for one AI or both (undefined). null = that AI did nothing that day. */
export function costDay(u: { day: string; usd: number; calls: number; seconds: number }, notes: Partial<Record<Ai, number>>, ai?: Ai): CostDay | null {
  const ais = ([1, 2] as const).filter((a) => notes[a]);
  if (!ais.length) ais.push(1); // no notes that day: only AI 1 existed without them
  if (ai && !ais.includes(ai)) return null;
  const part = !!ai && ais.length > 1;
  const share = part ? notes[ai]! / ((notes[1] ?? 0) + (notes[2] ?? 0)) : 1;
  return { day: u.day, rupees: u.usd * RUPEES_PER_USD * share, pictures: Math.round(u.calls * share), hours: u.seconds / 3600, ais: ai ? [ai] : ais, part };
}

/** Every camera with its last days, newest first. */
export async function cameraCosts(now: Date, ai?: Ai) {
  const first = dayKey(new Date(now.getTime() - (COST_DAYS - 1) * 86_400_000));
  const [cameras, usage, notes] = await Promise.all([
    prisma.camera.findMany({ orderBy: [{ site: "asc" }, { channel: "asc" }], select: { id: true, name: true } }),
    prisma.aiUsage.findMany({ where: { date: { gte: new Date(`${first}T00:00:00Z`) }, aiCalls: { gt: 0 } }, orderBy: { date: "desc" } }),
    prisma.$queryRaw<{ cameraId: string; day: string; model: string; n: number }[]>`
      SELECT "cameraId", to_char("capturedAt" + interval '330 minutes', 'YYYY-MM-DD') AS day, "model", count(*)::int AS n
      FROM "Description"
      WHERE "capturedAt" >= to_timestamp(${new Date(`${first}T00:00:00+05:30`).getTime() / 1000}::float8) AT TIME ZONE 'UTC'
      GROUP BY 1, 2, 3`,
  ]);
  const count = new Map<string, Partial<Record<Ai, number>>>();
  for (const r of notes) {
    const key = `${r.cameraId} ${r.day}`;
    const c = count.get(key) ?? {};
    c[aiOf(r.model)] = (c[aiOf(r.model)] ?? 0) + r.n;
    count.set(key, c);
  }
  return cameras.map((c) => ({
    ...c,
    days: usage
      .filter((u) => u.cameraId === c.id)
      .map((u) => {
        const day = u.date.toISOString().slice(0, 10);
        return costDay({ day, usd: u.estCostUsd, calls: u.aiCalls, seconds: u.secondsOn }, count.get(`${c.id} ${day}`) ?? {}, ai);
      })
      .filter((d) => d !== null),
  }));
}
