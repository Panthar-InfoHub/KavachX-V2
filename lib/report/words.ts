// The sentences of a report. Kavach AI writes them from the calculated facts; then every sentence is
// checked: numbers must come from the facts, and nothing may hint at how the report is made (decided
// 28 Dec 2026). A sentence that fails is replaced by our own plain one, so a report is always complete.
import { z } from "zod";
import { comparable, type AreaSummary, type ReportData } from "./summary";
import { targets } from "./targets";
import { BUSINESS } from "./business";
import { addDays, clock12, dayMonth, dayShort, duration, hourRange, one, percent } from "./format";

const s = z.string().min(1);
const item = z.object({ title: s, text: s });
const step = z.object({ title: s, text: s, tag: s });
const areaWords = z.object({
  morning: z.array(s),
  evening: z.array(s),
  busyLead: s,
  busyMean: s,
  crowd: z.array(s),
  second: z.array(s),
  focusMean: s,
  risk: s,
  fix: s,
});
export const wordsSchema = z.object({
  title: s,
  summaryTitle: s,
  summaryLead: s,
  findings: z.array(item),
  areas: z.array(areaWords),
  same: z.array(s),
  changed: z.array(s),
  plan: z.array(step),
  week: z.array(s),
  longer: z.array(step),
  outlook: s,
});
export type Words = z.infer<typeof wordsSchema>;
type AreaWords = z.infer<typeof areaWords>;
/** Written by us, never by the AI: they judge good or bad, and a number check can't tell when that is wrong. */
export type OwnWords = { hoursMean: string; goodNews: string };
export const ownWords = (d: ReportData): OwnWords[] => d.areas.map((a) => judge(a, d.kind === "daily"));

// ---------- facts for the AI ----------

const t = (a: { at: number; days: number } | null, day: boolean) =>
  a ? clock12(a.at) + (day ? "" : a.days === 1 ? " (known for one day only, not an average)" : ` (average of ${a.days} days)`) : "not known";
const daily = (d: ReportData) => d.kind === "daily";

export function areaFacts(a: AreaSummary, d: ReportData) {
  const desk = a.area.kind === "desk";
  const day = daily(d);
  const minutes = day ? (a.perDay.complete ? "" : " in the hours with figures") : a.perDay.complete ? " on a typical day" : " a day in the hours with figures";
  return {
    area: a.area.name,
    ...(desk
      ? { about: "A service desk where workshop customers are received." }
      : { about: "The sales floor with bikes on display, a sales desk and a round table. People include staff AND customers together; how many are customers is NOT known. The first person of the day may be staff or a customer: do not guess which." }),
    "days open with figures": a.open,
    [day ? "times" : "average times"]: {
      "lights on": t(a.times.lightsOn, day),
      [desk ? "first customer" : "first person on the floor"]: t(a.times.first, day),
      ...(desk ? { "desk staffed without breaks from": t(a.times.steady, day) } : {}),
      [desk ? "last customer" : "last person on the floor"]: t(a.times.last, day),
      "lights off": t(a.times.lightsOff, day),
    },
    "people in view on average": one(a.people),
    "most people at once": a.peak ? `${a.peak.people} at ${clock12(a.peak.at)} on ${dayMonth(a.peak.day)}` : "not known",
    ...(desk
      ? {
          "customer present, share of working hours": percent(a.customer),
          "three or more customers at once": duration(a.perDay.crowd) + minutes,
          "nobody at the desk, 9 AM to 7 PM": duration(a.perDay.empty) + minutes,
          "longest times with nobody at the desk": a.gaps.map((g) => `${dayMonth(g.day)}, ${clock12(g.from)} to ${clock12(g.to)}, ${duration(g.to - g.from)}`),
        }
      : {
          "ten or more people at once": duration(a.perDay.crowd) + minutes,
          "someone touching, sitting on or checking a bike": `at least ${duration(a.perDay.bikes)}${minutes}`,
        }),
    ...(desk ? { "papers, forms or writing in view, share of working hours": percent(a.papers) } : {}),
    "hour by hour": a.hours
      .filter((h) => h.people !== null)
      .map((h) =>
        desk
          ? `${hourRange(h.hour)}: ${one(h.people!)} people on average, customer present ${percent(h.customer)}, three or more customers ${percent(h.crowd)}, desk empty ${Math.round(h.empty)} min, ${h.level}`
          : `${hourRange(h.hour)}: ${one(h.people!)} people on average, ten or more people ${percent(h.crowd)} of the hour, ${h.level}`
      ),
    ...(a.busiest ? { "busiest hour": hourRange(a.busiest.hour) } : {}),
    ...(a.quietest ? { "quietest hour": hourRange(a.quietest.hour) } : {}),
    ...(a.full > 1
      ? {
          "complete days compared": a.days
            .filter((x) => x.state === "full")
            .map(
              (x) =>
                `${dayShort(x.day)}: ${one(x.people)} people on average, most at once ${x.peak}` +
                (desk ? `, customer present ${percent(x.customer)}, desk empty ${Math.round(x.emptyMin)} min` : "")
            ),
        }
      : {}),
    ...(a.before
      ? {
          [`compared with the average of the ${a.before.days} day(s) before, same hours only`]: {
            "people in view": `${one(a.before.now.people)} now, ${one(a.before.then.people)} before`,
            ...(desk
              ? {
                  "customer present": `${percent(a.before.now.customer)} now, ${percent(a.before.then.customer)} before`,
                  "desk empty": `${duration(a.before.now.empty)} now, ${duration(a.before.then.empty)} before`,
                }
              : {}),
          },
        }
      : {}),
    ...(a.weekdays.length ? { weekdays: a.weekdays.map((w) => `${w.name}: ${one(w.people)} people on average`) } : {}),
    "people seen while the lights were off": a.night.people.length
      ? a.night.people.slice(0, 6).map((p) => `${dayMonth(p.day)}, ${clock12(p.from)}, ${p.people}`)
      : "none",
  };
}

/** "Tue 29 – Wed 30 Dec" */
const pair = (a: string, b: string) => `${a.slice(0, 7) === b.slice(0, 7) ? dayShort(a).replace(/ \w+$/, "") : dayShort(a)} – ${dayShort(b)}`;
export const weekDays = (d: ReportData) => {
  // The plan starts the day after the period ends.
  const n = (i: number) => addDays(d.to, i);
  return [
    dayShort(n(1)),
    pair(n(2), n(3)),
    dayShort(n(4)),
    pair(n(5), n(7)),
    dayShort(n(8)),
  ];
};

export function facts(d: ReportData) {
  return JSON.stringify(
    {
      business: `${BUSINESS.name}, ${BUSINESS.line}`,
      report: daily(d) ? `One day: ${dayMonth(d.to)}` : `${dayMonth(d.from)} to ${dayMonth(d.to)}`,
      "working hours used": "9 AM to 7 PM",
      areas: d.areas.map((a) => areaFacts(a, d)),
      "missing or left out": d.notes,
      "our suggested targets for the coming week (new: the owner has not seen them before; only for plan, week and longer)": targets(d).map((r) => `${r[0]}: now ${r[1]}, target ${r[2]}`),
      "days in the coming week, in order": weekDays(d),
    },
    null,
    1
  );
}

export const SYSTEM = `You write a business report for the owner of a two-wheeler dealership in India. The owner is busy and not technical.
Style: plain, simple English. Short sentences. Friendly and direct ("your showroom"). Say what happened, why it matters and what to do.
Strict rules:
- Use only the facts given. Never invent a number, a time, a cause or an event. Copy numbers exactly as written; do not add, subtract, round, or say "double" or "half".
- Never say or hint how the information was collected. Do not use words like camera, AI, video, footage, image, detected, tracked, monitored, algorithm, data, sample, analysis. Just talk about the business: "Customers were at the desk for 68% of the day."
- Figures are shares of time or people in view at one moment. They are NOT visitor counts, sales or waiting times. Never say "10 customers visited".
- For the showroom you do not know who is staff and who is a customer: write "people", never customer numbers there.
- If a time is "not known", do not mention it.
- Some hours may be missing. Never describe missing hours as quiet or empty.
- Do not guess what people felt, wanted or waited for. Never say customers were kept waiting, or that interest was strong or high. Never promise sales or profit.
- Write "people" with counts such as "9 people at once". The only customer figures are shares of time and "three or more customers".
- Do not blame the staff or say they were late or missing. Do not mention targets outside plan, week and longer.
- Never advise measuring, watching or counting more, and do not write about missing figures outside the morning and evening points.
- The time at the bikes is a minimum: short moments are left out, and some of the people are staff. Always write "at least". Never call it a little or a lot, never compare it, and never set a goal for it or advise making it longer.
- Use everyday words: "use", not "utilize"; "improve" or "sort out", not "optimize"; "paperwork", not "administrative tasks". No marketing words.
- Headings in sentence case: only the first word and names get a capital letter.
- Do not advise fewer staff, later starts or saving on lights.
- Advice must follow from the facts, cost little, and be practical for a small dealership.`;

export function prompt(d: ReportData) {
  const areas = d.areas.map((a) => a.area.name).join(", then ");
  const compare = d.areas.filter(comparable).map((a) => a.area.name);
  return `Facts:
${facts(d)}

Write these parts. Lengths are maximums.
- title: cover headline, 3 to 7 words, about how the period went, for example "A full floor from midday". No numbers, no business name, not the word "report".
- summaryTitle: the main message in 3 to 8 words. No numbers.
- summaryLead: 2 or 3 sentences: how the period went and the one thing most worth fixing.
- findings: exactly 4, the most useful for the owner. title 2 to 6 words, no full stop at the end; text 1 or 2 sentences with the numbers that prove it.
- areas: one entry per area, in this order: ${areas}. For each:
  - morning: 2 or 3 short points on opening and the first hours. evening: 2 or 3 short points on the last hours and closing (if those hours are missing, use the last known hours).
  - busyLead: 1 or 2 sentences on the shape of the day. busyMean: 1 or 2 sentences naming the rushes and the quieter hours.
  - crowd: 2 or 3 short points on the most crowded hours. second: 2 or 3 short points, for a desk about papers at the counter, for the showroom only about the time at the bikes and how to welcome people there.
  - focusMean: 1 or 2 sentences: the opportunity in this.
  - risk, fix: 1 or 2 sentences each. For a desk they are about the times nobody was there. For the showroom they are about covering the floor in busy and quiet hours.
- same, changed: ${compare.length ? `2 or 3 short points each on what stayed the same and what changed between days, only for: ${compare.join(", ")}.` : "empty lists."}
- plan: exactly 5 changes to make in the coming week, most important first. title 3 to 8 words, no full stop; text 1 or 2 sentences; tag 1 to 3 words such as "Do first", "No cost", "Quick win".
- week: exactly 5 short lines, one for each of the coming days given, in order, spreading out the 5 changes. The last one is for checking the results. Do not repeat the date.
- longer: exactly 4 improvements for the next one to three months: title, text, tag (for example "1 month").
- outlook: 2 sentences to close, positive and honest.`;
}

// ---------- checks ----------

export const TECH =
  /\b(?:AI|A\.I\.|artificial intelligence|cameras?|cctv|videos?|footage|images?|pictures?|frames?|snapshots?|algorithms?|datasets?|detect\w*|track(?:ed|ing)|surveillance|monitored|sensors?|recordings?|recorded|kavach|gemini|google|descriptions?|monitor\w*|automated|automatically|analy[sz]ed|sampled?)\b/i;
const CLAIMS =
  /\b(?:customers?|people|visitors?|them|someone) (?:was |were |are |is |being |kept |left |to )*waiting\b|\b(?:strong|high|great|huge) interest\b|\ba lot of time\b|\bprofits?\b|\bhigh(?:er)? sales\b|\bboost sales\b|\bhappy customers\b|\bunserved\b|\bunattended\b|\bignored\b|\bnumber of customers\b|\bstaff\b[^.]{0,40}\b(?:late|did not|were not|are not|was not|is not|missing|absent)\b/i;
const BIKE_JUDGED =
  /\bbike (?:interaction|time)s?\b|\b(?:little|less|low|small|short|more|longer|increas\w+|rais\w+)\b[^.]{0,30}\b(?:time|interaction|contact)\b[^.]{0,40}\bbikes?\b|\btime\b[^.]{0,40}\bbikes?\b[^.]{0,30}\b(?:goal|small|little|low|short)\b/i;
const COUNTED_CUSTOMERS = /\b(?:\d+(?:\.\d+)?|four|five|six|seven|eight|nine|ten)\s+customers?\b/i;
export const numbers = (text: string) =>
  [...text.matchAll(/\d+(?:[:.,]\d+)*/g)].map((m) => m[0].replace(/,/g, "").replace(/^(\d+):00$/, "$1"));

export type Checker = (text: string, o?: { advice?: boolean; plan?: boolean; floor?: boolean }) => string | null;

/** Says what is wrong with a sentence, or null when it is fine. */
export function checker(d: ReportData): Checker {
  const known = new Set(numbers(facts(d)));
  return (text, o = {}) => {
    const tech = text.match(TECH);
    if (tech) return `uses the word "${tech[0]}"`;
    const claim = text.match(CLAIMS);
    if (claim) return `claims "${claim[0]}", which nobody can know from the facts`;
    if (BIKE_JUDGED.test(text)) return "judges the time at the bikes, which is only a minimum";
    if (/\bnot known\b/i.test(text)) return "mentions an unknown time";
    if (COUNTED_CUSTOMERS.test(text) && !/\b3 or more customers\b/i.test(text)) return "counts customers (the counts are people)";
    if (!o.plan && /\btargets?\b/i.test(text)) return "mentions a target outside the plan";
    if (o.plan && /\blights?\b|\bfigures\b/i.test(text)) return "gives advice on lights or figures";
    if (o.floor && /\b(?:\d+%?|one|two|three|four|five|six|seven|eight|nine|ten|several|many|few|no)\s+(?:\w+\s+)?(?:customers?|buyers?|visitors?)\b/i.test(text)) {
      return "gives a customer number for the showroom";
    }
    if (/\b(?:doubled?|twice|tripled?|half of|halved)\b/i.test(text) && !o.plan) return "does its own calculation";
    for (const n of numbers(text)) {
      if (known.has(n)) continue;
      // Advice may name a new clock time or a small amount ("by 8:45 AM", "within 15 minutes").
      if ((o.advice || o.plan) && /^\d{1,2}:(?:15|30|45)$/.test(n)) continue;
      if (o.plan && Number(n) <= 60) continue;
      return `uses the number ${n}, which is not in the facts`;
    }
    return null;
  };
}

/** Goes through the AI's text; every part that fails takes our own sentence. Returns the problems too. */
export function checked(raw: Words, d: ReportData): { words: Words; problems: string[] } {
  const own = plainWords(d);
  const check = checker(d);
  const problems: string[] = [];
  type O = Parameters<Checker>[1];
  const tidy = (x: string) => x.replace(/\s+/g, " ").replace(/\s*—\s*/g, ", ").replace(/(\d)-(?=\d)/g, "$1–").trim();
  // "Mon 28 Dec: Set up …" → "Set up …" (the date is already in the table)
  const undated = (x?: string) => x?.replace(/^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\w*\b[^:]{0,24}|\d[^:]{0,20}):\s*/, "");
  const text = (x: string | undefined, mine: string, o?: O) => {
    if (!x) return mine;
    const p = check(tidy(x), o);
    if (p) problems.push(`"${x.slice(0, 120)}" ${p}`);
    return p ? mine : tidy(x);
  };
  const lines = (xs: string[] | undefined, mine: string[], o?: O) => {
    const good = (xs ?? []).filter((x) => {
      const p = check(tidy(x), o);
      if (p) problems.push(`"${x.slice(0, 120)}" ${p}`);
      return !p;
    });
    return good.length ? good.slice(0, 3).map((x) => tidy(x).replace(/([^.!?])$/, "$1.")) : mine;
  };
  /** Keeps good items and fills up with our own until there are enough. */
  const items = <T extends { title: string; text: string }>(xs: T[], mine: T[], n: number, o?: O): T[] => {
    const good = xs.filter((x) => {
      const p = check(tidy(`${x.title}. ${x.text}`), o);
      if (p) problems.push(`"${x.title}: ${x.text.slice(0, 120)}" ${p}`);
      return !p;
    });
    const titles = new Set(good.map((g) => g.title));
    return [...good, ...mine.filter((m) => !titles.has(m.title))]
      .slice(0, n)
      .map((x) => ({ ...x, title: tidy(x.title).replace(/\.$/, ""), text: tidy(x.text) }));
  };
  const floorOnly = d.areas.every((a) => a.area.kind === "floor");

  const words: Words = {
    title: /\breport\b|sneh/i.test(raw.title) ? own.title : text(raw.title, own.title),
    summaryTitle: text(raw.summaryTitle, own.summaryTitle),
    summaryLead: text(raw.summaryLead, own.summaryLead, { floor: floorOnly }),
    findings: items(raw.findings, own.findings, 4, { floor: floorOnly }),
    areas: d.areas.map((a, i) => {
      const x: Partial<AreaWords> = raw.areas[i] ?? {};
      const m = own.areas[i];
      const o = { floor: a.area.kind === "floor" };
      return {
        morning: lines(x.morning, m.morning, o),
        evening: lines(x.evening, m.evening, o),
        busyLead: text(x.busyLead, m.busyLead, o),
        busyMean: text(x.busyMean, m.busyMean, o),
        crowd: lines(x.crowd, m.crowd, o),
        second: lines(x.second, m.second, o),
        focusMean: text(x.focusMean, m.focusMean, { ...o, advice: true }),
        risk: text(x.risk, m.risk, o),
        fix: text(x.fix, m.fix, { ...o, advice: true }),
      };
    }),
    same: own.same.length ? lines(raw.same, own.same) : [],
    changed: own.changed.length ? lines(raw.changed, own.changed) : [],
    plan: items(raw.plan, own.plan, 5, { plan: true }),
    week: own.week.map((m, i) => text(undated(raw.week[i]), m, { plan: true })),
    longer: items(raw.longer, own.longer, 4, { plan: true }),
    outlook: text(raw.outlook, own.outlook),
  };
  return { words, problems };
}

// ---------- our own sentences ----------

function judge(a: AreaSummary, day: boolean): OwnWords {
  const { first, steady, last } = a.times;
  const about = day ? "" : "on average ";
  const aDay = day ? "" : " a day";
  const until = last ? ` Plan cover until about ${clock12(last.at)}, when the last ${a.area.kind === "desk" ? "customer" : "person"} left.` : "";
  const busy = a.busiest;
  if (a.area.kind === "desk") {
    const morning =
      first && steady
        ? steady.at > first.at + 2
          ? `The first customer came ${about}at ${clock12(first.at)}, but the desk was staffed without breaks only from ${clock12(steady.at)}. Have someone at the desk before the first customer.`
          : `The desk was staffed ${about}from ${clock12(steady.at)}, before or with the first customer at ${clock12(first.at)}. Keep it that way.`
        : "Plan the desk around the hours customers really come, not only the posted hours.";
    return {
      hoursMean: morning + until,
      goodNews:
        busy && busy.empty < 5
          ? `In the busiest hour, ${hourRange(busy.hour)}, the desk was almost never empty${busy.empty >= 1 ? `: only ${duration(busy.empty)}` : ""}.`
          : `The desk had someone at it for most of the working hours. It was empty for ${duration(a.perDay.empty)}${aDay}.`,
    };
  }
  const open = BUSINESS.openHour * 60;
  return {
    hoursMean:
      (first
        ? first.at > open + 5
          ? `The first person was on the floor at ${clock12(first.at)}. Have someone there from ${clock12(open)}, so nobody walks into an empty showroom.`
          : `Someone was on the floor from ${clock12(first.at)}. Keep it that way.`
        : "Plan the floor around the hours people are really there, not only the posted hours.") + until,
    goodNews: busy
      ? `The showroom draws people for most of the day: ${one(a.people)} in view on average, and ${one(busy.people!)} in the busiest hour, ${hourRange(busy.hour)}.`
      : `There were ${one(a.people)} people in view on average.`,
  };
}

export function plainWords(d: ReportData): Words {
  const day = daily(d);
  const areas = d.areas.map((a): AreaWords => {
    const desk = a.area.kind === "desk";
    const { lightsOn, first, last, lightsOff } = a.times;
    const who = desk ? "customer" : "person";
    const busy = a.busiest ? hourRange(a.busiest.hour) : "the middle of the day";
    const quiet = a.quietest ? hourRange(a.quietest.hour) : "the early morning";
    const about = day ? "" : "on average ";
    const firstHour = a.hours.find((h) => h.people !== null);
    const lastHour = a.hours.findLast((h) => h.people !== null);
    const gap = a.gaps[0];
    const bikes = duration(a.perDay.bikes);
    return {
      morning: [
        ...(lightsOn ? [`The lights came on ${about}at ${clock12(lightsOn.at)}.`] : []),
        ...(first ? [`The first ${who} was seen ${about}at ${clock12(first.at)}.`] : []),
        ...(firstHour ? [`From ${hourRange(firstHour.hour)} there were ${one(firstHour.people!)} people in view on average.`] : []),
      ],
      evening: [
        ...(last ? [`The last ${who} left ${about}at ${clock12(last.at)}.`] : []),
        ...(lightsOff ? [`The lights went off ${about}at ${clock12(lightsOff.at)}.`] : []),
        ...(lastHour ? [`From ${hourRange(lastHour.hour)} there were ${one(lastHour.people!)} people in view on average.`] : []),
      ],
      busyLead: `Average number of people in view each hour, staff included. The ${a.area.short} was busiest from ${busy}.`,
      busyMean: `The busiest hour was ${busy}. The quietest was ${quiet}.`,
      crowd: [
        desk
          ? `Three or more customers were there at once for ${duration(a.perDay.crowd)}${day ? "" : " a day"}.`
          : `Ten or more people were on the floor at once for ${duration(a.perDay.crowd)}${day ? "" : " a day"}.`,
        ...(a.peak ? [`The fullest moment had ${a.peak.people} people, at ${clock12(a.peak.at)} on ${dayMonth(a.peak.day)}.`] : []),
      ],
      second: desk
        ? [`Papers, forms or writing were in view for ${percent(a.papers)} of working hours.`, "A separate place for filling in forms would free the desk for the next customer."]
        : [`Someone was touching, sitting on or checking a bike for at least ${bikes}${day ? "" : " a day"}.`, "Some of them may be your own staff. A customer who touches a bike is often interested and worth greeting first."],
      focusMean: desk
        ? "A second person at the desk in the fullest hours would keep it moving."
        : "Keep one person free on the floor in the fullest hours, so nobody has to look for help.",
      risk: desk
        ? gap
          ? `The longest time with nobody at the desk was ${clock12(gap.from)} to ${clock12(gap.to)} on ${dayMonth(gap.day)}. A customer walking in then finds nobody.`
          : "Even a short time without anyone at the desk can cost a customer."
        : `From ${busy} the floor is at its fullest. That is when someone can be missed.`,
      fix: desk
        ? "Name one person who covers the desk in each hour, including lunch."
        : "Name one person for the floor in each busy hour, with no other job in that time.",
    };
  });

  const findings = d.areas.flatMap((a, i) => {
    const w = areas[i];
    return [
      { title: `Busiest time in the ${a.area.short}`, text: w.busyMean },
      { title: a.area.kind === "desk" ? "Time without anyone at the desk" : "A full floor", text: a.area.kind === "desk" ? judge(a, day).goodNews : w.crowd[0] },
      { title: a.area.kind === "desk" ? "Customers at the desk" : "Interest in the bikes", text: a.area.kind === "desk" ? `A customer was present for ${percent(a.customer)} of working hours.` : w.second[0] },
      { title: `The fullest moment in the ${a.area.short}`, text: w.crowd[1] ?? w.crowd[0] },
    ];
  });
  // Take turns between areas, so both are in the first four.
  const turns = d.areas.length > 1 ? [findings[0], findings[4], findings[1], findings[5]] : findings;

  const several = d.areas.filter(comparable);
  const top = d.areas[0];
  const topBusy = top?.busiest ? hourRange(top.busiest.hour) : "the busiest hour";
  return {
    title: day ? "One day at your business" : "How your business is running",
    summaryTitle: "The main points at a glance",
    summaryLead: d.areas.map((a) => `The ${a.area.short} was busiest from ${a.busiest ? hourRange(a.busiest.hour) : "midday"}, with ${one(a.people)} people in view on average over the working hours.`).join(" "),
    findings: turns,
    areas,
    same: several.map((a) => `The ${a.area.short} was usually busiest from ${a.busiest ? hourRange(a.busiest.hour) : "midday"}.`),
    changed: several.map((a) =>
      a.before
        ? `The ${a.area.short} had ${one(a.before.now.people)} people in view on average, against ${one(a.before.then.people)} before.`
        : `The fullest moment in the ${a.area.short} was on ${a.peak ? dayMonth(a.peak.day) : "a normal day"}.`
    ),
    plan: [
      { title: "Cover the busiest hour fully", text: `Keep everyone available from ${topBusy}. Move breaks and paperwork to a quieter hour.`, tag: "Do first" },
      { title: "Plan lunch in turns", text: "Agree who covers each half hour, so there is always someone to greet people.", tag: "No cost" },
      { title: "Be ready before opening", text: "Finish cleaning and set up the desk before the first people arrive.", tag: "Quick win" },
      { title: "Greet people quickly", text: "Ask the team to greet everyone who walks in, even when busy.", tag: "No cost" },
      { title: "Keep the counter clear", text: "Give people a separate place to fill in forms, so the desk is free for the next person.", tag: "Low cost" },
    ],
    week: ["Agree the cover plan with the team.", "Try the plan in the busiest hours.", "Talk to the team about what worked.", "Keep the plan going over the weekend.", "Compare the new report with the targets below."],
    longer: [
      { title: "Plan shifts around the real day", text: "Match start and finish times to the hours people are really there.", tag: "1 month" },
      { title: "Move forms off paper", text: "Job cards and bills sent by message save time at the counter.", tag: "1–3 months" },
      { title: "Offer times for pickups", text: "Suggest quieter hours for collecting a bike, to ease the rush.", tag: "2 weeks" },
      { title: "Review the results every week", text: "Look at the same few targets each week to see which changes worked.", tag: "Habit" },
    ],
    outlook: "Small changes to who covers which hour can start right away. The next report will show whether they worked.",
  };
}
