// Turns the saved day figures into everything a report shows. Plain calculation, no AI.
import { AREAS, BUSINESS, type Area } from "./business";
import type { DayFigures, HourFigures, Span } from "./figures";
import { clock12, dayList, dayMonth, list, weekday } from "./format";

export type ReportKind = "daily" | "monthly";
export type AlertRow = { rule: string; area: string; count: number; correct: number; wrong: number };

export type HourRow = {
  hour: number;
  /** null = no figures for this hour. */
  people: number | null;
  customer: number;
  crowd: number;
  empty: number; // minutes a day
  bikes: number;
  level: "Quiet" | "Steady" | "Busy" | "Very busy" | null;
};
export type DayRow = {
  day: string;
  state: "full" | "part" | "closed" | "none";
  people: number;
  peak: number;
  customer: number;
  crowdMin: number;
  emptyMin: number;
  bikesMin: number;
  hoursKnown: number;
  hours: (number | null)[]; // people per working hour
  emptyHours: number[]; // minutes per working hour
  lightsOn: number | null;
  first: number | null;
  steady: number | null;
  last: number | null;
  lightsOff: number | null;
};
export type Average = { at: number; days: number } | null;

export type AreaSummary = {
  area: Area;
  days: DayRow[];
  open: number; // days open with figures
  full: number;
  hours: HourRow[];
  people: number;
  customer: number;
  customers: number;
  papers: number;
  /** Minutes: of the day (daily) or of a typical day, built up hour by hour (longer reports).
   *  complete = every working hour has figures. */
  perDay: { crowd: number; empty: number; bikes: number; complete: boolean };
  peak: { people: number; at: number; day: string } | null;
  busiest: HourRow | null;
  quietest: HourRow | null;
  times: { lightsOn: Average; first: Average; steady: Average; last: Average; lightsOff: Average };
  gaps: (Span & { day: string })[];
  night: { minutes: number; people: (Span & { day: string; people: number })[] };
  /** One day next to the average of earlier days, over the same hours. */
  before: { days: number; hours: number; now: Compare; then: Compare } | null;
  weekdays: { name: string; days: number; people: number; customer: number }[];
};
export type Compare = { people: number; customer: number; crowd: number; empty: number };

export type ReportData = {
  kind: ReportKind;
  from: string;
  to: string;
  days: number;
  areas: AreaSummary[];
  /** Areas with nothing to show, with the reason in plain words. */
  without: string[];
  alerts: AlertRow[];
  alertCount: number;
  /** Plain notes on missing hours and accuracy. */
  notes: string[];
};

const { openHour: OPEN, closeHour: CLOSE } = BUSINESS;
const WORK = CLOSE - OPEN;
const HALF_HOUR = 1800;
const work = (d: DayFigures) => d.hours.slice(OPEN, CLOSE);
const sum = (hs: HourFigures[], k: keyof HourFigures) => hs.reduce((n, h) => n + h[k], 0);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function stateOf(d: DayFigures): DayRow["state"] {
  const hs = work(d);
  const known = sum(hs, "recorded");
  if (known < 3600) return "none";
  // Closed: next to nobody all day (at least three hours seen).
  if (known >= 3 * 3600 && sum(hs, "people") / known < 0.05) return "closed";
  return known >= WORK * 3600 * 0.95 ? "full" : "part";
}
/** Days can be compared fairly: the same hours, or complete days only. */
export const comparable = (a: AreaSummary) => !!a.before || a.full > 1;
/** Has enough to say something about this day (used to pick the last day with figures). */
export const hasFigures = (d: DayFigures) => stateOf(d) === "full" || stateOf(d) === "part";

function dayRow(d: DayFigures): DayRow {
  const hs = work(d);
  const known = sum(hs, "recorded") || 1;
  return {
    day: d.day,
    state: stateOf(d),
    people: sum(hs, "people") / known,
    peak: d.peak?.people ?? 0,
    customer: sum(hs, "customer") / known,
    crowdMin: sum(hs, "crowd") / 60,
    emptyMin: sum(hs, "empty") / 60,
    bikesMin: sum(hs, "bikes") / 60,
    hoursKnown: sum(hs, "recorded") / 3600,
    hours: hs.map((h) => (h.recorded >= HALF_HOUR ? h.people / h.recorded : null)),
    emptyHours: hs.map((h) => h.empty / 60),
    lightsOn: d.lightsOn,
    first: d.first,
    steady: d.steady,
    last: d.last,
    lightsOff: d.lightsOff,
  };
}

function compare(ds: DayFigures[], hours: number[]): Compare {
  const hs = ds.flatMap((d) => hours.map((h) => d.hours[h])).filter((h) => h.recorded >= HALF_HOUR);
  const known = sum(hs, "recorded") || 1;
  // Minutes over the shared hours of one day.
  const min = (k: "crowd" | "empty") => (sum(hs, k) / known) * hours.length * 60;
  return { people: sum(hs, "people") / known, customer: sum(hs, "customer") / known, crowd: min("crowd"), empty: min("empty") };
}

function summarise(area: Area, all: DayFigures[], earlier: DayFigures[], kind: ReportKind): AreaSummary {
  const rows = all.map(dayRow);
  const ds = all.filter(hasFigures);
  const everyHour = ds.flatMap(work);
  const known = sum(everyHour, "recorded") || 1;

  const hours: HourRow[] = Array.from({ length: WORK }, (_, i) => {
    const hs = ds.map((d) => d.hours[OPEN + i]).filter((h) => h.recorded >= HALF_HOUR);
    const k = sum(hs, "recorded");
    if (!k) return { hour: OPEN + i, people: null, customer: 0, crowd: 0, empty: 0, bikes: 0, level: null };
    return {
      hour: OPEN + i,
      people: sum(hs, "people") / k,
      customer: sum(hs, "customer") / k,
      crowd: sum(hs, "crowd") / k,
      empty: (sum(hs, "empty") / k) * 60,
      bikes: sum(hs, "bikes") / k,
      level: null,
    };
  });
  const seen = hours.filter((h) => h.people !== null);
  const size = (h: HourRow) => (area.kind === "desk" ? h.customer : h.people!);
  const top = Math.max(...seen.map((h) => h.people!), 0.1);
  for (const h of seen) {
    const [very, busy, steady] = area.kind === "desk" ? [0.8, 0.65, 0.25] : [0.9, 0.7, 0.35];
    const x = area.kind === "desk" ? h.customer : h.people! / top;
    h.level = x >= very ? "Very busy" : x >= busy ? "Busy" : x >= steady ? "Steady" : "Quiet";
  }
  const order = [...seen].sort((a, b) => size(b) - size(a));

  const fullRows = rows.filter((r) => r.state === "full");
  const typical = (f: (h: HourRow) => number) => seen.reduce((n, h) => n + f(h), 0);
  const perDay =
    kind === "daily"
      ? { crowd: rows[0]?.crowdMin ?? 0, empty: rows[0]?.emptyMin ?? 0, bikes: rows[0]?.bikesMin ?? 0, complete: fullRows.length > 0 }
      : { crowd: typical((h) => h.crowd * 60), empty: typical((h) => h.empty), bikes: typical((h) => h.bikes * 60), complete: seen.length === WORK };
  const time = (k: "lightsOn" | "first" | "steady" | "last" | "lightsOff"): Average => {
    const xs = ds.map((d) => d[k]).filter((x) => x !== null);
    return xs.length ? { at: Math.round(mean(xs)), days: xs.length } : null;
  };

  const best = ds.filter((d) => d.peak).sort((a, b) => b.peak!.people - a.peak!.people)[0];

  let before: AreaSummary["before"] = null;
  if (kind === "daily" && ds.length === 1) {
    const past = earlier.filter(hasFigures).slice(-7);
    const shared = Array.from({ length: WORK }, (_, i) => OPEN + i).filter(
      (h) => ds[0].hours[h].recorded >= HALF_HOUR && past.some((p) => p.hours[h].recorded >= HALF_HOUR)
    );
    if (shared.length >= 3) {
      before = { days: past.length, hours: shared.length, now: compare(ds, shared), then: compare(past, shared) };
    }
  }

  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const fullDays = all.filter((d) => stateOf(d) === "full");
  const weekdays =
    fullDays.length >= 7
      ? names.flatMap((name) => {
          const hs = fullDays.filter((d) => weekday(d.day) === name);
          const k = sum(hs.flatMap(work), "recorded");
          return hs.length
            ? [{ name, days: hs.length, people: sum(hs.flatMap(work), "people") / k, customer: sum(hs.flatMap(work), "customer") / k }]
            : [];
        })
      : [];

  return {
    area,
    days: rows,
    open: ds.length,
    full: fullRows.length,
    hours,
    people: sum(everyHour, "people") / known,
    customer: sum(everyHour, "customer") / known,
    customers: sum(everyHour, "customers") / known,
    papers: sum(everyHour, "papers") / known,
    perDay,
    peak: best ? { ...best.peak!, day: best.day } : null,
    busiest: order[0] ?? null,
    quietest: order.at(-1) ?? null,
    times: { lightsOn: time("lightsOn"), first: time("first"), steady: time("steady"), last: time("last"), lightsOff: time("lightsOff") },
    gaps: ds
      .flatMap((d) => d.gaps.map((g) => ({ ...g, day: d.day })))
      .sort((a, b) => b.to - b.from - (a.to - a.from))
      .slice(0, 5),
    night: {
      minutes: all.reduce((n, d) => n + d.night.recorded, 0),
      people: all.flatMap((d) =>
        d.night.people
          // The people who switch the lights on or off are not "after hours".
          .filter((p) => (d.lightsOff === null || Math.abs(p.from - d.lightsOff) > 15) && (d.lightsOn === null || Math.abs(d.lightsOn - p.to) > 15))
          .map((p) => ({ ...p, day: d.day }))
      ),
    },
    before,
    weekdays,
  };
}

/** Missing time between 7 AM and 9 PM of 15 minutes or more. */
const dayGaps = (d: DayFigures) =>
  d.missing
    .map((m) => ({ from: Math.max(m.from, 7 * 60), to: Math.min(m.to, 21 * 60) }))
    .filter((m) => m.to - m.from >= 15);

export function buildData(
  kind: ReportKind,
  from: string,
  to: string,
  figures: Map<string, DayFigures[]>, // by area path, oldest first, from…to
  earlier: Map<string, DayFigures[]>,
  alerts: AlertRow[]
): ReportData {
  const areas: AreaSummary[] = [];
  const without: string[] = [];
  const notes: string[] = [];
  for (const area of AREAS) {
    const all = figures.get(area.path) ?? [];
    const s = summarise(area, all, earlier.get(area.path) ?? [], kind);
    const closed = s.days.filter((d) => d.state === "closed").map((d) => d.day);
    if (!s.open) {
      without.push(
        closed.length
          ? `The ${area.short} was closed on ${dayList(closed)}.`
          : `There are no figures for the ${area.short} ${kind === "daily" ? "on this day" : "in this period"}.`
      );
      continue;
    }
    areas.push(s);
    if (closed.length) notes.push(`The ${area.short} was closed on ${dayList(closed)}, so ${closed.length > 1 ? "those days are" : "that day is"} left out.`);

    const gappy = all.filter((d) => hasFigures(d) && dayGaps(d).length);
    if (gappy.length === 1 || (gappy.length && kind === "daily")) {
      for (const d of gappy) {
        const spans = dayGaps(d).map((g) => `${g.from <= 7 * 60 ? "before" : `${clock12(g.from)} to`} ${g.to >= 21 * 60 ? "closing" : clock12(g.to)}`);
        notes.push(`No figures for the ${area.short} on ${dayMonth(d.day)}: ${list(spans)}.`);
      }
    } else if (gappy.length) {
      notes.push(`Some hours have no figures for the ${area.short} on ${dayList(gappy.map((d) => d.day))}. Averages use only the hours with figures.`);
    }
    if (kind === "monthly") {
      const have = new Set(s.days.filter((d) => d.state !== "none").map((d) => d.day));
      const none: string[] = [];
      for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
        const day = new Date(t).toISOString().slice(0, 10);
        if (!have.has(day)) none.push(day);
      }
      if (none.length && none.length <= 6) notes.push(`No figures for the ${area.short} on ${dayList(none)}.`);
      else if (none.length) notes.push(`The ${area.short} has figures for ${have.size} days of this period.`);
    }
  }
  notes.unshift("Figures are close estimates. People in view include your staff.");
  return {
    kind,
    from,
    to,
    days: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1,
    areas,
    without,
    alerts,
    alertCount: alerts.reduce((n, a) => n + a.count, 0),
    notes: [...notes, ...without],
  };
}

