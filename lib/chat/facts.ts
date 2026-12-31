// Collects what we really know for one question: calculated figures, the last look, alerts and matching
// moments. No AI here, except the search for matching moments.
import { prisma } from "@/lib/prisma";
import { AREAS, BUSINESS } from "@/lib/report/business";
import type { DayFigures } from "@/lib/report/figures";
import { addDays, clock12, dayMonth, dayShort, duration, hourLabel, hourRange, one, percent } from "@/lib/report/format";
import { alertsFor, figuresFor } from "@/lib/report/report";
import { type AreaSummary, buildData, stateOf } from "@/lib/report/summary";
import { areaFacts } from "@/lib/report/words";
import { searchDescriptions } from "@/lib/watcher-search";
import { notesSaying } from "@/lib/word-match";
import { dayKey } from "@/lib/when";
import type { ChatMoment } from "./types";

const RECORDING_HOURS = Number(process.env.RECORDING_HOURS) || 48;
/** Day-by-day, hour-by-hour detail for at most this many days; longer ranges get the averages. */
const DETAIL_DAYS = 7;

export type Wanted = {
  from: string;
  to: string;
  /** Hours of the day, 0–24, when the question names a time. */
  fromHour: number | null;
  toHour: number | null;
  /** What to look for among the moments; empty = nothing. */
  search: string;
  /** The same as word groups: a matching sentence has a word of every group. */
  words: string[][];
  alerts: boolean;
  /** The question is about this very moment. */
  now: boolean;
};
export type Gathered = {
  text: string;
  moments: Map<string, ChatMoment>;
  /** Those of them that matched what was searched for and still have a clip. */
  matches: ChatMoment[];
  any: boolean;
};

const minuteOf = (d: Date) => Math.floor(((d.getTime() / 60_000 + 330) % 1440 + 1440) % 1440);
const unix = (day: string, minute: number) => Date.parse(`${day}T00:00:00+05:30`) / 1000 + minute * 60;

/** First and last day we have any record of. */
export async function knownDays(): Promise<{ first: string; last: string } | null> {
  const [r] = await prisma.$queryRaw<{ first: Date | null; last: Date | null }[]>`
    SELECT min("capturedAt") AS first, max("capturedAt") AS last FROM "Description"`;
  return r?.first && r.last ? { first: dayKey(new Date(r.first)), last: dayKey(new Date(r.last)) } : null;
}

export async function gather(w: Wanted, now: Date): Promise<Gathered> {
  const today = dayKey(now);
  const cameras = await prisma.camera.findMany({
    where: { mediamtxPath: { in: AREAS.map((a) => a.path) } },
    select: { id: true, mediamtxPath: true },
  });
  const areaOf = (id: string) => AREAS.find((a) => a.path === cameras.find((c) => c.id === id)?.mediamtxPath);
  const idOf = (path: string) => cameras.find((c) => c.mediamtxPath === path)?.id;

  const range = {
    from: new Date(unix(w.from, (w.fromHour ?? 0) * 60) * 1000),
    to: new Date(Math.min(unix(w.to, (w.toHour ?? 24) * 60) * 1000, now.getTime())),
  };
  const [figures, alertRows, alertList, exact, similar, latest] = await Promise.all([
    figuresFor(w.from, w.to),
    w.alerts ? alertsFor(w.from, w.to) : [],
    w.alerts
      ? prisma.alert.findMany({
          where: { type: "SOP", startTime: { gte: range.from, lte: range.to } },
          select: { id: true, startTime: true, cameraId: true, review: true, rule: { select: { textAsTyped: true } } },
          orderBy: { startTime: "desc" },
          take: 8,
        })
      : [],
    withWords(w.words, cameras.map((c) => c.id), range),
    // The rest of the answer still works when the search does not.
    w.search
      ? searchDescriptions({ q: w.search, cameraIds: cameras.map((c) => c.id), ...range }).catch((e) => {
          console.error(`chat search: ${(e as Error).message}`);
          return [];
        })
      : [],
    w.now
      ? prisma.description.findMany({
          where: { capturedAt: { gte: new Date(now.getTime() - 20 * 60_000) } },
          select: { cameraId: true, capturedAt: true, peopleCount: true, text: true },
          orderBy: { capturedAt: "desc" },
          take: 40,
        })
      : [],
  ]);

  // The search by meaning mixes up "sitting on a bike" and "sitting at a table", so the moments whose own
  // words fit come first, and the similar ones only fill in when there are none.
  const found = exact.length ? exact : similar;

  // Moments the answer can point at. The AI only picks from these ids.
  const moments = new Map<string, ChatMoment>();
  const lines: string[] = [];
  const oldest = now.getTime() / 1000 - RECORDING_HOURS * 3600 + 600;
  // Clips start 20 s early: notes from before the watcher fix of 28 Dec are stamped about 10 s late.
  const add = (cameraId: string | undefined, at: number, what: string, href?: string) => {
    const area = cameraId && areaOf(cameraId);
    if (!area) return;
    const id = `m${moments.size + 1}`;
    const day = dayKey(new Date(at * 1000));
    const when = `${dayShort(day)}, ${clock12(minuteOf(new Date(at * 1000)))}`;
    moments.set(id, {
      label: `${area.name}, ${when}`,
      href: href ?? (at > oldest ? `/clip?cam=${cameraId}&start=${Math.floor(at - 20)}&end=${Math.ceil(at + 10)}` : null),
    });
    lines.push(`${id}: ${area.name}, ${when}${moments.get(id)!.href ? "" : " (clip no longer kept)"}: ${what}`);
  };

  const days = Math.round((Date.parse(w.to) - Date.parse(w.from)) / 86_400_000) + 1;
  const data = buildData(days === 1 ? "daily" : "monthly", w.from, w.to, figures, new Map(), alertRows);
  for (const a of data.areas) {
    const id = idOf(a.area.path);
    if (a.peak) add(id, unix(a.peak.day, a.peak.at), `the most people at once (${a.peak.people})`);
    for (const g of a.gaps.slice(0, 4)) add(id, unix(g.day, g.from), `nobody at the desk until ${clock12(g.to)} (${duration(g.to - g.from)})`);
    for (const p of a.night.people.slice(0, 3)) add(id, unix(p.day, p.from), `${p.people} seen while the lights were off`);
  }
  const matches: ChatMoment[] = [];
  for (const m of found.slice(0, 8)) {
    // An empty room is worth knowing but not worth a clip, so it gets no id.
    if (/\b(?:no|zero) (?:people|persons?|one|customers? or staff)\b|\bno-one\b|\bis empty\b/i.test(m.text)) {
      const at = new Date(m.bestAt * 1000);
      lines.push(`no clip: ${areaOf(m.cameraId)?.name}, ${dayShort(dayKey(at))}, ${clock12(minuteOf(at))}: ${m.text}`);
    } else {
      add(m.cameraId, m.bestAt, `what was seen: ${m.text}`);
      const added = [...moments.values()].at(-1);
      if (added?.href && !matches.includes(added)) matches.push(added);
    }
  }
  for (const a of alertList) {
    add(
      a.cameraId,
      a.startTime.getTime() / 1000,
      `alert "${a.rule?.textAsTyped ?? "removed rule"}" (${a.review === "correct" ? "marked correct" : a.review === "false_alarm" ? "marked false" : "not checked, may be false"})`,
      `/clip?alert=${a.id}`
    );
  }

  // An evening alone is too little for the day's figures, but its closing time is known.
  let notes = data.notes;
  for (const area of AREAS) {
    for (const d of figures.get(area.path) ?? []) {
      const times = stateOf(d) === "none" ? dayTimes(d) : [];
      if (!times.length) continue;
      if (days === 1) notes = notes.filter((n) => n !== `There are no figures for the ${area.short} on this day.`);
      notes = [...notes, `The ${area.short} has figures for only a small part of ${dayMonth(d.day)}, but this is known: ${times.join(", ")}.`];
    }
  }

  const live = AREAS.flatMap((area) => {
    const l = latest.find((x) => x.cameraId === idOf(area.path));
    return [l ? `${area.name}, ${clock12(minuteOf(l.capturedAt))}: ${l.peopleCount ?? 0} people in view. ${l.text}` : `${area.name}: no current view`];
  });

  const text = JSON.stringify(
    {
      "days asked about": w.from === w.to ? dayMonth(w.to) : `${dayMonth(w.from)} to ${dayMonth(w.to)}`,
      ...(w.now ? { "right now": live } : {}),
      ...(w.to === today
        ? {
            note: `It is ${clock12(minuteOf(now))}. Today is not over: today's figures only run until now.`,
          }
        : {}),
      areas: data.areas.map((a) => ({ ...areaFacts(a, data), ...emptyHours(a) })),
      "missing or left out": notes,
      ...(days <= DETAIL_DAYS
        ? { "each day, hour by hour (only hours with figures)": AREAS.flatMap((a) => (figures.get(a.path) ?? []).map((d) => dayLine(a.name, d))).filter(Boolean) }
        : {}),
      ...(w.alerts
        ? {
            alerts: data.alerts.length
              ? data.alerts.map((a) => `${a.area}: "${a.rule}": ${a.count} times (${a.correct} marked correct, ${a.wrong} marked false, ${a.count - a.correct - a.wrong} not checked, may be false)`)
              : "no alerts in this time",
          }
        : {}),
      moments: lines.length ? lines : "none found",
    },
    null,
    1
  )
    .replace(/(\d)\.0\b/g, "$1")
    // Said plainly, or the answer gives these minutes as time spent sitting on bikes, or as the time each visitor spends there.
    .replaceAll("someone touching, sitting on or checking a bike", "someone looking closely at, touching or sitting on a bike (total of a whole day for everybody together, staff included; NOT the time one visitor spends; how long people SAT is not known)");
  return { text, moments, matches, any: data.areas.length > 0 || latest.length > 0 || found.length > 0 || alertRows.length > 0 };
}

/** Newest moments whose notes say it, at least 2 minutes apart; those seen twice in a row come alone when there are any. */
async function withWords(words: string[][], cameraIds: string[], range: { from: Date; to: Date }) {
  const hits = await notesSaying(words, cameraIds, range, 400);
  const sure = hits.filter((h) => h.twice);
  const moments: { cameraId: string; bestAt: number; text: string }[] = [];
  for (const h of sure.length ? sure : hits) {
    if (moments.some((m) => m.cameraId === h.cameraId && Math.abs(m.bestAt - h.at) < 120)) continue;
    moments.push({ cameraId: h.cameraId, bestAt: h.at, text: sure.length ? h.text : `(seen only once, may be a mistake) ${h.text}` });
    if (moments.length === 8) break;
  }
  return moments;
}

/** The hours in which the desk is empty longest. Said outright, or advice sends staff to the busiest hour instead. */
export function emptyHours(a: Pick<AreaSummary, "area" | "hours">): Record<string, string> {
  if (a.area.kind !== "desk") return {};
  const most = a.hours.filter((h) => h.people !== null && Math.round(h.empty) >= 3).sort((x, y) => y.empty - x.empty);
  return {
    "hours when the desk is empty longest (cover is needed THEN)": most.length
      ? `${most.slice(0, 3).map((h) => `${hourRange(h.hour)}: ${Math.round(h.empty)} min`).join("; ")}.${most.length > 3 ? "" : " In all other hours hardly ever empty."}`
      : "none: hardly ever empty in any hour",
  };
}

/** What is known about the opening and closing of one day. */
function dayTimes(d: DayFigures): string[] {
  const t = (m: number | null) => (m === null ? null : clock12(m));
  const who = d.kind === "desk" ? "customer" : "person";
  return [
    d.lightsOn !== null && `lights on ${t(d.lightsOn)}`,
    d.first !== null && `first ${who} ${t(d.first)}`,
    d.steady !== null && `desk staffed without breaks from ${t(d.steady)}`,
    d.last !== null && `last ${who} ${t(d.last)}`,
    d.lightsOff !== null && `lights off ${t(d.lightsOff)}`,
  ].filter((x) => x !== false);
}

/** One day of one area in one line. */
function dayLine(name: string, d: DayFigures): string {
  const times = [...dayTimes(d), ...(d.peak ? [`most people at once ${d.peak.people} at ${clock12(d.peak.at)}`] : [])];
  const hours = d.hours.flatMap((h, i) => {
    const working = i >= BUSINESS.openHour && i < BUSINESS.closeHour;
    if (h.recorded < 900 || (!working && h.people / h.recorded < 0.05)) return [];
    const desk = d.kind === "desk" ? `, customer present ${percent(h.customer / h.recorded)}, desk empty ${Math.round(h.empty / 60)} min` : "";
    return [`${hourLabel(i)}: ${one(h.people / h.recorded)} people on average${desk}`];
  });
  return hours.length ? `${name}, ${dayShort(d.day)}: ${[...times, ...hours].join("; ")}` : "";
}

/** Keeps a range inside the days we know, at most the last 31. null = nothing known for it. */
export function clampDays(from: string, to: string, known: { first: string; last: string }, today: string) {
  const last = to > today ? today : to;
  let first = from < known.first ? known.first : from;
  const earliest = addDays(last, -30);
  if (first < earliest) first = earliest;
  return first > last ? null : { from: first, to: last };
}
