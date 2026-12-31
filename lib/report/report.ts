// Makes the two downloadable reports (server-side only):
//   daily   = the last complete day with figures (yesterday when it has any)
//   monthly = the last 30 days up to yesterday, or as many as there are
// Figures are worked out one day at a time and saved, then the words are written once and saved.
// The PDF itself is drawn on each download (under a second).
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeOnVm } from "@/lib/vm-worker";
import { dayKey } from "@/lib/when";
import { AREAS, BUSINESS } from "./business";
import { dayFigures, FIGURES_VERSION, type DayFigures } from "./figures";
import { addDays } from "./format";
import { buildData, hasFigures, type AlertRow, type ReportData, type ReportKind } from "./summary";
import { checked, plainWords, prompt, SYSTEM, wordsSchema, type Words } from "./words";

/** Raise when the report's content changes, so saved reports are written again. */
const REPORT_VERSION = 7;
const MONTH = 30;

const ist = (day: string) => new Date(`${day}T00:00:00+05:30`);

/** Days with records, per area path, oldest first. */
async function daysWithRecords(from: string, to: string) {
  const rows = await prisma.$queryRaw<{ path: string; id: string; day: string }[]>`
    SELECT c."mediamtxPath" AS path, c."id" AS id,
           to_char(d."capturedAt" + interval '330 minutes', 'YYYY-MM-DD') AS day
    FROM "Description" d JOIN "Camera" c ON c."id" = d."cameraId"
    WHERE d."capturedAt" >= to_timestamp(${ist(from).getTime() / 1000}::float8) AT TIME ZONE 'UTC'
      AND d."capturedAt" <  to_timestamp(${ist(addDays(to, 1)).getTime() / 1000}::float8) AT TIME ZONE 'UTC'
    GROUP BY 1, 2, 3 ORDER BY 3`;
  return rows.filter((r) => AREAS.some((a) => a.path === r.path));
}

/** Saves a row; HTTP mode has no upsert, and two people may ask at the same moment. */
async function save(key: string, version: number, content: object) {
  const data = { version, content: JSON.parse(JSON.stringify(content)) };
  const done = await prisma.report.updateMany({ where: { key }, data });
  if (done.count) return;
  await prisma.report.create({ data: { key, ...data } }).catch((e: { code?: string }) => {
    if (e.code !== "P2002") throw e; // someone else has just saved the same report
  });
}

/** Days worked out in the last minutes, or being worked out now. A day is about 1 MB of text to fetch, and one
 *  chat question asks for the same day several times. */
const recent = new Map<string, { at: number; figures: Promise<DayFigures> }>();
const KEEP_MS = 5 * 60_000;

function once(key: string, make: () => Promise<DayFigures>): Promise<DayFigures> {
  const now = Date.now();
  for (const [k, r] of recent) if (now - r.at >= KEEP_MS) recent.delete(k);
  const had = recent.get(key);
  if (had) return had.figures;
  const mine = { at: now, figures: make() };
  recent.set(key, mine);
  // A failed one is not kept: the next question tries again.
  mine.figures.catch(() => {
    if (recent.get(key) === mine) recent.delete(key);
  });
  return mine.figures;
}

/** Figures per area for a range of days: saved ones, and the missing ones worked out now.
 *  Today is not saved (the day is not over), only kept for a few minutes. */
export async function figuresFor(from: string, to: string): Promise<Map<string, DayFigures[]>> {
  const wanted = await daysWithRecords(from, to);
  const today = dayKey(new Date());
  const key = (w: { path: string; day: string }) => `day:${w.path}:${w.day}`;
  const saved = await prisma.report.findMany({ where: { key: { in: wanted.map(key) }, version: FIGURES_VERSION } });
  const byKey = new Map(saved.map((r) => [r.key, r.content as unknown as DayFigures]));

  const missing = wanted.filter((w) => !byKey.has(key(w)));
  const workOut = async (w: (typeof wanted)[number]) => {
    const rows = await prisma.description.findMany({
      where: { cameraId: w.id, capturedAt: { gte: ist(w.day), lt: ist(addDays(w.day, 1)) } },
      select: { capturedAt: true, text: true, peopleCount: true, isNight: true },
      orderBy: { capturedAt: "asc" },
    });
    const f = dayFigures(
      w.day,
      AREAS.find((a) => a.path === w.path)!.kind,
      rows.map((r) => ({ at: r.capturedAt.getTime() / 1000, text: r.text, people: r.peopleCount, night: r.isNight })),
      BUSINESS.openHour,
      BUSINESS.closeHour
    );
    if (w.day < today) await save(key(w), FIGURES_VERSION, f);
    return f;
  };
  const work = async () => {
    for (let w = missing.shift(); w; w = missing.shift()) {
      const day = w;
      // After midnight a day is worked out again: what was kept in the evening is not the whole day.
      byKey.set(key(day), await once(`${key(day)}:${day.day < today ? "whole" : "so far"}`, () => workOut(day)));
    }
  };
  // One day is about 1 MB of text: a few at a time, never all in one query (that breaks off).
  await Promise.all(Array.from({ length: 6 }, work));

  const out = new Map<string, DayFigures[]>();
  for (const a of AREAS) out.set(a.path, wanted.filter((w) => w.path === a.path).map((w) => byKey.get(key(w))!));
  return out;
}

export async function alertsFor(from: string, to: string): Promise<AlertRow[]> {
  const rows = await prisma.alert.findMany({
    where: { type: "SOP", startTime: { gte: ist(from), lt: ist(addDays(to, 1)) } },
    select: { startTime: true, review: true, reason: true, rule: { select: { textAsTyped: true } }, camera: { select: { mediamtxPath: true } } },
    orderBy: { startTime: "asc" },
  });
  const out = new Map<string, AlertRow>();
  for (const r of rows) {
    const area = AREAS.find((a) => a.path === r.camera.mediamtxPath);
    if (!area) continue;
    const typed = (r.rule?.textAsTyped ?? "A rule that was removed").trim().replace(/\s+/g, " ");
    const rule = typed[0].toUpperCase() + typed.slice(1);
    const row = out.get(area.path + rule) ?? { rule, area: area.name, count: 0, correct: 0, wrong: 0 };
    row.count++;
    if (r.review === "correct") row.correct++;
    if (r.review === "false_alarm") row.wrong++;
    out.set(area.path + rule, row);
  }
  return [...out.values()].sort((a, b) => b.count - a.count);
}

export type Period = { kind: ReportKind; from: string; to: string; yesterday: string };

/** Which days each report covers right now; null = nothing to report yet. Quick: no texts are read. */
export async function periods(now: Date): Promise<{ daily: Period | null; monthly: Period | null }> {
  const yesterday = addDays(dayKey(now), -1);
  const start = addDays(yesterday, 1 - MONTH);
  // A day counts when an area has records over at least an hour of the working day.
  const rows = await prisma.$queryRaw<{ path: string; day: string; slots: number }[]>`
    SELECT c."mediamtxPath" AS path, to_char(d."capturedAt" + interval '330 minutes', 'YYYY-MM-DD') AS day,
           count(DISTINCT floor(extract(epoch FROM d."capturedAt") / 900))::int AS slots
    FROM "Description" d JOIN "Camera" c ON c."id" = d."cameraId"
    WHERE d."capturedAt" >= to_timestamp(${ist(start).getTime() / 1000}::float8) AT TIME ZONE 'UTC'
      AND d."capturedAt" <  to_timestamp(${ist(addDays(yesterday, 1)).getTime() / 1000}::float8) AT TIME ZONE 'UTC'
      AND extract(hour FROM d."capturedAt" + interval '330 minutes') BETWEEN ${BUSINESS.openHour} AND ${BUSINESS.closeHour - 1}
      AND d."peopleCount" > 0
    GROUP BY 1, 2 ORDER BY 2`;
  const days = [...new Set(rows.filter((r) => r.slots >= 4 && AREAS.some((a) => a.path === r.path)).map((r) => r.day))];
  if (!days.length) return { daily: null, monthly: null };
  const last = days.at(-1)!;
  return {
    daily: { kind: "daily", from: last, to: last, yesterday },
    monthly: { kind: "monthly", from: days[0], to: yesterday, yesterday },
  };
}

/** Kavach AI's words, checked. One more try when much of it fails the checks; our own words if it can't answer. */
async function writeWords(data: ReportData): Promise<{ words: Words; written: boolean }> {
  const schema = z.toJSONSchema(wordsSchema);
  delete (schema as { $schema?: string }).$schema;
  try {
    const ask = async (extra: string) => checked(wordsSchema.parse(await writeOnVm(SYSTEM, prompt(data) + extra, schema)), data);
    let best = await ask("");
    if (best.problems.length > 2) {
      const again = await ask(`\n\nAn earlier try broke the rules. Do not repeat these mistakes:\n${best.problems.slice(0, 12).map((p) => `- ${p}`).join("\n")}`).catch(() => null);
      if (again && again.problems.length < best.problems.length) best = again;
    }
    if (best.problems.length) console.warn(`report words: ${best.problems.length} part(s) replaced\n${best.problems.join("\n")}`);
    return { words: best.words, written: true };
  } catch (e) {
    console.error(`report words failed, using plain ones: ${(e as Error).message}`);
    return { words: plainWords(data), written: false };
  }
}

export async function makeReport(kind: ReportKind): Promise<{ data: ReportData; words: Words } | null> {
  const p = (await periods(new Date()))[kind];
  if (!p) return null;
  const key = `${kind}:${p.to}`;
  const saved = await prisma.report.findFirst({ where: { key, version: REPORT_VERSION } });
  if (saved) return saved.content as unknown as { data: ReportData; words: Words };

  const [figures, earlier, alerts] = await Promise.all([
    figuresFor(p.from, p.to),
    kind === "daily" ? figuresFor(addDays(p.from, -7), addDays(p.from, -1)) : new Map<string, DayFigures[]>(),
    alertsFor(p.from, p.to),
  ]);
  if (![...figures.values()].flat().some(hasFigures)) return null;
  const data = buildData(kind, p.from, p.to, figures, earlier, alerts);
  const { words, written } = await writeWords(data);
  // Plain words are not kept: the next download tries again.
  if (written) await save(key, REPORT_VERSION, { data, words });
  return { data, words };
}

export const reportFileName = (d: ReportData) =>
  `${BUSINESS.name.replace(/\s+/g, "-")}-${d.kind === "daily" ? `daily-report-${d.to}` : `report-${d.from}-to-${d.to}`}.pdf`;
