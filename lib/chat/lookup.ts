// What the chat assistant can look up (assistant.ts decides what it needs). Every figure is worked out by our
// own code; the AI only chooses and explains. Server-side only.
import { prisma } from "@/lib/prisma";
import { AREAS, BUSINESS, CUSTOMER_GUESS } from "@/lib/report/business";
import type { DayFigures } from "@/lib/report/figures";
import { addDays, clock12, dayLong, dayMonth, dayShort } from "@/lib/report/format";
import { figuresFor } from "@/lib/report/report";
import { stateOf } from "@/lib/report/summary";
import { dayKey } from "@/lib/when";
import { clampDays, gather, type Wanted } from "./facts";
import type { ChatMoment } from "./types";

const RECORDING_HOURS = Number(process.env.RECORDING_HOURS) || 48;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const unix = (day: string, minute: number) => Date.parse(`${day}T00:00:00+05:30`) / 1000 + minute * 60;

export type Found = { text: string; moments: Map<string, ChatMoment> };

/** Figures, matching moments and alerts for some days. */
export async function lookUp(w: Wanted, known: { first: string; last: string }, now: Date): Promise<Found> {
  const today = dayKey(now);
  if (!DAY.test(w.from) || !DAY.test(w.to) || w.from > w.to) w = { ...w, from: known.first, to: today };
  const inside = clampDays(w.from, w.to, known, today);
  if (!inside) {
    const why = w.from > today ? "That day has not come yet." : `We only have figures from ${dayLong(known.first)} on.`;
    return { text: `${w.from} to ${w.to}: nothing is known for these days. ${why}`, moments: new Map() };
  }
  const [g, figures] = await Promise.all([gather({ ...w, ...inside }, now), figuresFor(inside.from, inside.to)]);
  const extra: string[] = [];
  const missing: { path: string; day: string; minute: number; what: string }[] = [];
  for (const a of AREAS) {
    const days = figures.get(a.path) ?? [];
    for (const d of days) {
      if (stateOf(d) === "closed") extra.push(`${a.name}, ${dayShort(d.day)}: CLOSED all day, nobody was there (lights going on do not mean it was open).`);
      else extra.push(...customers(a.name, d));
    }
    // The first and last person of a day can be shown too.
    if (inside.from >= addDays(inside.to, -1)) {
      for (const d of days.filter((x) => stateOf(x) !== "closed")) {
        if (d.first !== null) missing.push({ path: a.path, day: d.day, minute: d.first, what: a.kind === "desk" ? "first customer of the day" : "first person of the day (staff or customer, not known)" });
        if (d.last !== null && d.day < today) missing.push({ path: a.path, day: d.day, minute: d.last, what: a.kind === "desk" ? "last customer of the day" : "last person of the day" });
      }
    }
  }
  const more = await Promise.all(missing.slice(0, 8).map((m) => at(m.path, m.day, m.minute, m.what, now)));
  const moments = new Map(g.moments);
  for (const m of more) if (m) extra.push(add(moments, m));
  if (w.from < inside.from) extra.push(`The days before ${dayLong(known.first)} are not known.`);
  return { text: plain([g.text, ...extra].join("\n")), moments };
}

const about = (n: string) => (Number(n) < 0.5 ? "hardly anyone" : `about ${Math.round(Number(n))}`);

/** The reports' figures in words a shop owner uses: whole people and minutes, no averages, decimals or shares. */
export function plain(text: string): string {
  return text
    .replace(/(\d+(?:\.\d+)?) people on average/g, (_, n) => (Number(n) < 0.5 ? "hardly anyone there" : `${about(n)} ${Math.round(Number(n)) === 1 ? "person" : "people"} there at a time`))
    .replace(/"people in view on average": "([\d.]+)"/g, (_, n) => `"people there at a time": "${about(n)}"`)
    .replace(/"people in view": "([\d.]+) now, ([\d.]+) before"/g, (_, a, b) => `"people there at a time": "${about(a) === about(b) ? `${about(a)}, the same as before` : `${about(a)} now, ${about(b)} before`}"`)
    // One hour: minutes of it.
    .replace(/(ten or more people) (\d+)% of the hour/g, (_, what, n) => `${what} for ${Math.round(n * 0.6)} min of the hour`)
    .replace(/customer present (\d+)%, three or more customers (\d+)%/g, (_, a, b) => `a customer there for ${Math.round(a * 0.6)} min of the hour, three or more customers for ${Math.round(b * 0.6)} min`)
    .replace(/(\d+ [AP]M: [^;"]*?)customer present (\d+)%/g, (_, start, n) => `${start}a customer there for ${Math.round(n * 0.6)} min of the hour`)
    // Longer times: so many of every 10 minutes.
    .replace(/customer present (\d+)%/g, (_, n) => `a customer there for about ${Math.round(n / 10)} of every 10 minutes`)
    .replace(/, share of working hours": "(\d+)%"/g, (_, n) => `": "about ${Math.round(n / 10)} of every 10 minutes"`)
    .replace(/"customer present": "(\d+)% now, (\d+)% before"/g, (_, a, b) => `"customer there, of every 10 minutes": "about ${Math.round(a / 10)} now, about ${Math.round(b / 10)} before"`)
    .replaceAll('"average times"', '"usual times"')
    .replace(/\(average of (\d+) days\)/g, "(usual, from $1 days)")
    .replaceAll("compared with the average of the", "compared with what was usual in the")
    .replaceAll("Averages use only the hours with figures.", "Only the hours with figures are used.");
}

/** A very rough number of customers for one day: customer time in view divided by how long one usually stays. */
function customers(name: string, d: DayFigures): string[] {
  const kind = AREAS.find((a) => a.name === name)!.kind;
  const { staff, stay } = CUSTOMER_GUESS[kind];
  const hours = d.hours.slice(BUSINESS.openHour, BUSINESS.closeHour);
  const seen = hours.reduce((t, h) => t + h.recorded, 0) / 3600;
  if (seen < 2) return [];
  const time = hours.reduce((t, h) => t + (kind === "desk" ? h.customers : Math.max(0, h.people - staff * h.recorded)), 0) / 60;
  const five = (n: number) => Math.max(5, Math.round(n / 5) * 5);
  const all = hours.length;
  return [
    `${name}, ${dayShort(d.day)}: ROUGH ESTIMATE of customers: ${five((time / stay) * 0.75)} to ${five((time / stay) * 1.33)}${
      seen < all - 0.5 ? `, for only ${Math.round(seen)} of the ${all} working hours, so the whole day had more` : ""
    }. It assumes ${kind === "floor" ? `${staff} staff in view and ` : ""}${stay} minutes per customer; not a count.`,
  ];
}

type Moment = { moment: ChatMoment; line: string };
const add = (moments: Map<string, ChatMoment>, m: Moment) => {
  const id = `m${moments.size + 1}`;
  moments.set(id, m.moment);
  return `${id}: ${m.line}`;
};

/** What was seen in an area around one minute of one day. */
async function at(path: string, day: string, minute: number, what: string, now: Date): Promise<Moment | null> {
  const area = AREAS.find((a) => a.path === path)!;
  const s = unix(day, minute);
  const notes = await prisma.description.findMany({
    where: { camera: { mediamtxPath: path }, capturedAt: { gte: new Date((s - 180) * 1000), lte: new Date((s + 240) * 1000) } },
    select: { cameraId: true, capturedAt: true, text: true },
    orderBy: { capturedAt: "asc" },
  });
  if (!notes.length) return null;
  const near = notes.reduce((b, n) => (Math.abs(+n.capturedAt / 1000 - s) < Math.abs(+b.capturedAt / 1000 - s) ? n : b));
  const t = +near.capturedAt / 1000;
  const kept = t > now.getTime() / 1000 - RECORDING_HOURS * 3600 + 600;
  const time = clock12(((t / 60 + 330) % 1440 + 1440) % 1440 | 0);
  const label = `${area.name}, ${dayShort(day)}, ${time}`;
  // The seconds after it tell what the person did.
  const after = notes.filter((n) => n.capturedAt > near.capturedAt).slice(0, 3).map((n) => n.text);
  return {
    moment: { label, href: kept ? `/clip?cam=${near.cameraId}&start=${Math.floor(t - 20)}&end=${Math.ceil(t + 10)}` : null },
    line: `${label}${kept ? "" : " (clip no longer kept)"}: ${what}. Seen: ${near.text}${after.length ? ` Then: ${after.join(" / ")}` : ""}`,
  };
}

/** One exact moment the owner names ("the showroom at 1 PM yesterday"). */
export async function lookAt(q: { area: string; day: string; time: string }, now: Date): Promise<Found> {
  const m = /^(\d{1,2}):(\d{2})$/.exec(q.time);
  const area = AREAS.find((a) => a.kind === (q.area === "reception" ? "desk" : "floor"))!;
  const moments = new Map<string, ChatMoment>();
  if (!m || !DAY.test(q.day)) return { text: "", moments };
  const minute = Number(m[1]) * 60 + Number(m[2]);
  const found = await at(area.path, q.day, minute, `closest to ${clock12(minute)}`, now);
  return { text: found ? add(moments, found) : `${area.name}, ${dayMonth(q.day)}, ${clock12(minute)}: nothing is known around this time.`, moments };
}

/** The watch rules there are now. */
export async function rulesNow(): Promise<string> {
  const rows = await prisma.rule.findMany({
    where: { status: { in: ["active", "paused"] } },
    select: { textAsTyped: true, status: true, cooldownMinutes: true, camera: { select: { mediamtxPath: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  const lines = rows.flatMap((r) => {
    const area = AREAS.find((a) => a.path === r.camera.mediamtxPath);
    return area ? [`${area.name}: "${r.textAsTyped}" (${r.status}, cool-down ${r.cooldownMinutes} min)`] : [];
  });
  return `Watch rules there are now:\n${lines.join("\n") || "none"}`;
}

/** Joins several results; their moment ids are numbered on, so each id stands for one moment. */
export function join(parts: Found[]): Found {
  const moments = new Map<string, ChatMoment>();
  const text = parts.map((p) => {
    const shift = moments.size;
    for (const [id, m] of p.moments) moments.set(`m${Number(id.slice(1)) + shift}`, m);
    return p.text.replace(/\bm(\d+)(?=: )/g, (_, n) => `m${Number(n) + shift}`);
  });
  return { text: text.filter(Boolean).join("\n\n"), moments };
}
