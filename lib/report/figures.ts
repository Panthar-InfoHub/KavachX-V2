// One area's figures for one day, worked out from its saved descriptions. Plain calculation, no AI:
// every number in a report comes from here. Times are minutes after midnight, India time.
import type { AreaKind } from "./business";

/** Raise when the calculation changes, so saved day figures are worked out again. */
export const FIGURES_VERSION = 2;

export type Seen = { at: number; text: string; people: number | null; night: boolean };
export type Span = { from: number; to: number };

export type HourFigures = {
  /** Seconds with a record in this hour (3600 = all of it). The rest are seconds or person-seconds. */
  recorded: number;
  people: number;
  customer: number;
  crowd: number; // desk: three or more customers; floor: ten or more people
  customers: number;
  empty: number; // nobody at the desk
  papers: number;
  bikes: number; // someone touching, sitting on or checking a bike, seen twice in a row
};

export type DayFigures = {
  v: number;
  day: string; // 2026-12-27
  kind: AreaKind;
  hours: HourFigures[]; // 24
  /** Times without a record. */
  missing: Span[];
  lightsOn: number | null;
  lightsOff: number | null;
  first: number | null; // first customer (desk) or first person (floor)
  last: number | null;
  steady: number | null; // desk staffed without breaks from here
  peak: { people: number; at: number } | null;
  /** Longest times with nobody at the desk, in working hours. */
  gaps: Span[];
  /** Lights off: minutes with a record, and when people were seen. */
  night: { recorded: number; people: (Span & { people: number })[] };
};

const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, single: 1, another: 1, second: 1, third: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, several: 3, multiple: 3, numerous: 3, many: 3, some: 2, few: 3,
};
const counting = (who: string) =>
  new RegExp(
    String.raw`\b(?:(the|these|those|other|no|a few|a|an|one|single|another|second|third|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|multiple|numerous|many|some|\d+)\s+)?(?:(?:other|male|female|more|additional|standing|seated|waiting|young|potential|second)\s+){0,2}${who}\b`,
    "gi"
  );
const CUSTOMERS = counting("customers?");
const STAFF = counting("(?:staff(?: members?| persons?)?|employees?)");

/** Adds up "two customers", "a staff member" …; people already mentioned ("the customer") don't count again. */
function count(text: string, who: RegExp) {
  let n = 0;
  let mentioned = false;
  for (const m of text.matchAll(who)) {
    const word = m[1]?.toLowerCase();
    const before = text.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
    if (word === "no" || /\b(no|without|empty of|free of|or)\s+$/.test(before)) continue;
    const again = word === "the" || word === "these" || word === "those" || word === "other" || word === undefined;
    if (again) mentioned = true;
    else n += word === "a few" ? 3 : (WORDS[word] ?? Number(word));
  }
  return { n, mentioned };
}

/** How many customers a description mentions (0 when it says there are none). */
export function customersIn(text: string, people: number | null): number {
  const c = count(text, CUSTOMERS);
  const n = c.n || (c.mentioned ? (/\bcustomers\b/i.test(text) ? 2 : 1) : 0);
  if (!n || people === null) return n;
  // Never more than the people who are left after the staff.
  return Math.max(1, Math.min(n, people - Math.min(count(text, STAFF).n, people)));
}

const NOBODY_AT_DESK =
  /\b(?:no one|nobody|no person|no people|no staff(?: members?)?|no employees?)\b(?! else)[^.,;]{0,40}?\b(?:at|behind)\s+(?:the\s+)?(?:reception|front)?\s*(?:desk|counter)\b|\breception desk (?:is|appears|remains) (?:currently )?(?:empty|unattended|unmanned|vacant|unstaffed)/i;
export const deskEmptyIn = (text: string, people: number | null) => people === 0 || NOBODY_AT_DESK.test(text);

const BIKE =
  /\b(?:touch(?:es|ing)?|sit(?:s|ting)? on|seated on|lean(?:s|ing)? (?:on|over|against)|inspect(?:s|ing)?|examin(?:es|ing)|push(?:es|ing)?|hold(?:s|ing)?(?: on to| onto)?|check(?:s|ing)?|crouch(?:es|ing)?[^.]{0,20})\b[^.]{0,35}\b(?:motorcycles?|scooters?|bikes?)\b/i;
/** One thought per part: "holding a phone, while motorcycles are on display" is not about holding a motorcycle. */
export const thoughts = (text: string) => text.split(/(?<=[.;])\s+|,\s+|\s+while\s+/);
const DENIED = /\b(?:no|not|none|nobody|without|neither)\b/i;
export const says = (text: string, test: (part: string) => boolean) => thoughts(text).some((p) => test(p) && !DENIED.test(p));
export const bikeInterestIn = (text: string) => says(text, (p) => BIKE.test(p));

/**
 * A single record can be wrong, so something short counts only when a second one says the same within this
 * many seconds (one picture every 10 s, one may be missing). Checked on 35 bike records against the video
 * (28 Dec 2026): it dropped all 10 wrong ones and kept 16 of the 22 right ones.
 */
export const TWICE_S = 25;
export const seenTwice = (at: number, others: number[]) => others.some((o) => o !== at && Math.abs(o - at) <= TWICE_S);

const PAPERS = /\b(?:papers?|paperwork|documents?|forms?|bills?|writing|writes)\b/i;

/** A record counts until the next one, or this long at most: a quiet picture is looked at again every 10 minutes. */
const HOLD_S = 12 * 60;
/** Before a longer break, the last record counts only briefly. */
const LAST_S = 10;

const DAY_S = 86_400;
const minute = (s: number) => Math.round(s / 60);

/** seen: this day's records, oldest first; `at` = unix seconds. */
export function dayFigures(day: string, kind: AreaKind, seen: Seen[], open: number, close: number): DayFigures {
  const start = Date.parse(`${day}T00:00:00+05:30`) / 1000;
  const atBikes = kind === "floor" ? seen.filter((s) => bikeInterestIn(s.text)).map((s) => s.at) : [];
  const items = seen
    .map((s) => ({ ...s, s: s.at - start }))
    .filter((s) => s.s >= 0 && s.s < DAY_S)
    .map((s, i, all) => {
      const next = all[i + 1]?.s ?? DAY_S;
      return {
        s: s.s,
        end: next - s.s <= HOLD_S ? next : Math.min(s.s + LAST_S, DAY_S),
        people: s.people ?? 0,
        night: s.night,
        customers: kind === "desk" ? customersIn(s.text, s.people) : 0,
        empty: kind === "desk" && deskEmptyIn(s.text, s.people),
        papers: PAPERS.test(s.text),
        bikes: atBikes.includes(s.at) && seenTwice(s.at, atBikes),
      };
    });

  // Hours
  const hours: HourFigures[] = Array.from({ length: 24 }, () => ({
    recorded: 0, people: 0, customer: 0, crowd: 0, customers: 0, empty: 0, papers: 0, bikes: 0,
  }));
  for (const i of items) {
    for (let a = i.s; a < i.end; ) {
      const h = Math.floor(a / 3600);
      const b = Math.min(i.end, (h + 1) * 3600);
      const w = b - a;
      const x = hours[h];
      x.recorded += w;
      x.people += w * i.people;
      x.customers += w * i.customers;
      if (i.customers >= 1) x.customer += w;
      if (kind === "desk" ? i.customers >= 3 : i.people >= 10) x.crowd += w;
      if (i.empty) x.empty += w;
      if (i.papers) x.papers += w;
      // "At least": pictures can be a minute apart (smart guard), so one record says little about the time after it.
      if (i.bikes) x.bikes += Math.max(0, Math.min(b, i.s + TWICE_S) - a);
      a = b;
    }
  }

  // Times without a record (the first quiet record of a day can come up to 12 minutes in)
  const missing: Span[] = [];
  let covered = 0;
  for (const i of items) {
    if (i.s - covered > HOLD_S) missing.push({ from: minute(covered), to: minute(i.s) });
    covered = Math.max(covered, i.end);
  }
  if (DAY_S - covered > HOLD_S) missing.push({ from: minute(covered), to: 1440 });
  const known = (from: number, to: number) => !missing.some((m) => m.from * 60 < to && m.to * 60 > from);

  /** Share of recorded time between two moments for which test is true. */
  const share = (from: number, to: number, test: (i: (typeof items)[number]) => boolean) => {
    let all = 0;
    let yes = 0;
    for (const i of items) {
      const w = Math.min(i.end, to) - Math.max(i.s, from);
      if (w <= 0) continue;
      all += w;
      if (test(i)) yes += w;
    }
    return all ? yes / all : 0;
  };

  // Lights: on = the first bright picture after 5 AM that stays bright; off = the first dark one after 4 PM that stays dark.
  const on = items.find((i) => i.s >= 5 * 3600 && !i.night && share(i.s, i.s + 900, (x) => !x.night) >= 0.85);
  const off = items.find((i) => i.s >= 16 * 3600 && i.night && share(i.s, i.s + 1200, (x) => x.night) >= 0.9);
  const lightsOn = on && known(Math.max(0, on.s - 1200), on.s) ? on.s : null;
  const lightsOff = off && known(off.s - 1200, off.s) ? off.s : null;

  // First and last customer (or person): seen twice within 3 minutes, so one odd record does not count.
  const there = (i: (typeof items)[number]) => (kind === "desk" ? i.customers : i.people) > 0;
  const lit = items.filter((i) => !i.night && i.s >= (on?.s ?? 5 * 3600) && i.s < (off?.s ?? DAY_S));
  const firstI = lit.findIndex((i, n) => there(i) && lit[n + 1] && there(lit[n + 1]) && lit[n + 1].s - i.s <= 180);
  // Before closing, people walk in and out of view and lamps go off one by one: one empty picture may lie
  // between the two, and a dark one counts until the lights are off for good.
  const evening = items.filter((i) => i.s >= (on?.s ?? 5 * 3600) && i.s < (off?.s ?? DAY_S));
  const lastI = evening.findLastIndex((i, n) => there(i) && [evening[n - 1], evening[n - 2]].some((o) => o && there(o) && i.s - o.s <= 180));
  const first = firstI >= 0 && lightsOn !== null && known(lightsOn, lit[firstI].s) ? lit[firstI].s : null;
  // Not until the next picture: that one can be minutes later, and its clip would show an empty room.
  const last = lastI >= 0 && lightsOff !== null && known(evening[lastI].s, lightsOff) ? Math.min(evening[lastI].end, evening[lastI].s + LAST_S) : null;

  const steadyI =
    kind === "desk" && lightsOn !== null
      ? lit.find((i) => !i.empty && i.s + 900 < DAY_S && share(i.s, i.s + 900, (x) => !x.empty) >= 0.9)
      : undefined;
  const steady = steadyI && known(lightsOn ?? 0, steadyI.s) ? steadyI.s : null;

  // Most people at once: the count must hold for two records in a row.
  let peak: DayFigures["peak"] = null;
  for (let n = 0; n + 1 < items.length; n++) {
    if (items[n + 1].s - items[n].s > 130) continue;
    const p = Math.min(items[n].people, items[n + 1].people);
    if (p > (peak?.people ?? 0)) peak = { people: p, at: minute(items[n].s) };
  }

  // Desk empty in working hours: joined over interruptions shorter than 30 seconds.
  const gaps: { from: number; to: number }[] = [];
  for (const i of items) {
    const from = Math.max(i.s, open * 3600);
    const to = Math.min(i.end, close * 3600);
    if (!i.empty || to <= from) continue;
    const g = gaps.at(-1);
    if (g && from - g.to < 30) g.to = to;
    else gaps.push({ from, to });
  }

  // Lights off
  const night: DayFigures["night"] = { recorded: 0, people: [] };
  const dark = items.filter((i) => i.night && (i.s < (on?.s ?? 5 * 3600) || i.s >= (off?.s ?? 19 * 3600)));
  let nightS = 0;
  dark.forEach((i, n) => {
    nightS += i.end - i.s;
    if (i.people < 1) return;
    const near = (o?: (typeof dark)[number]) => !!o && o.people > 0 && Math.abs(o.s - i.s) <= 180;
    if (!near(dark[n - 1]) && !near(dark[n + 1])) return;
    const g = night.people.at(-1);
    if (g && i.s / 60 - g.to < 5) {
      g.to = Math.round(i.s / 60);
      g.people = Math.max(g.people, i.people);
    } else night.people.push({ from: Math.floor(i.s / 60), to: Math.round(i.s / 60), people: i.people });
  });
  night.recorded = minute(nightS);

  const m = (s: number | null) => (s === null ? null : minute(s));
  return {
    v: FIGURES_VERSION,
    day,
    kind,
    hours: hours.map((h) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k, Math.round(v)])) as HourFigures),
    missing,
    lightsOn: m(lightsOn),
    lightsOff: m(lightsOff),
    first: m(first),
    last: m(last),
    steady: m(steady),
    peak,
    gaps: gaps
      .filter((g) => g.to - g.from >= 60)
      .sort((a, b) => b.to - b.from - (a.to - a.from))
      .slice(0, 8)
      .map((g) => ({ from: minute(g.from), to: minute(g.to) })),
    night,
  };
}
