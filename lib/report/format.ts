// How dates, times and numbers are written in a report (Indian owner: 12-hour clock).
const D = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...o });
const at = (day: string) => new Date(`${day}T12:00:00+05:30`);

const shortF = D({ weekday: "short", day: "numeric", month: "short" });
const plainF = D({ day: "numeric", month: "short" });
const longF = D({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthF = D({ day: "numeric", month: "long" });

/** "Thu 24 Dec" */
export const dayShort = (day: string) => shortF.format(at(day)).replace(",", "");
/** "24 Dec" */
export const dayPlain = (day: string) => plainF.format(at(day));
/** "24 December" */
export const dayMonth = (day: string) => monthF.format(at(day));
/** "Thursday 24 December 2026" */
export const dayLong = (day: string) => longF.format(at(day)).replace(",", "");
export const weekday = (day: string) => dayLong(day).split(" ")[0];

/** "23 – 25 December 2026" */
export function period(from: string, to: string) {
  if (from === to) return dayLong(from);
  const year = to.slice(0, 4);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))} – ${dayMonth(to)} ${year}`;
  return `${dayMonth(from)}${from.slice(0, 4) === year ? "" : ` ${from.slice(0, 4)}`} – ${dayMonth(to)} ${year}`;
}

export const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** 1065 → "5:45 PM" */
export function clock12(minutes: number) {
  const m = Math.round(minutes) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
/** 11 → "11 AM–12 PM", 13 → "1–2 PM" */
export function hourRange(h: number, to = h + 1) {
  const half = (x: number) => (x % 24 < 12 ? "AM" : "PM");
  const n = (x: number) => x % 12 || 12;
  return half(h) === half(to) ? `${n(h)}–${n(to)} ${half(h)}` : `${n(h)} ${half(h)}–${n(to)} ${half(to)}`;
}
export const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** 83 → "1 h 23 min" */
export function duration(minutes: number) {
  const m = Math.round(minutes);
  return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}
export const percent = (x: number) => `${Math.round(x * 100)}%`;
export const one = (x: number) => x.toFixed(1);
/** "26 and 27 December" */
export function dayList(days: string[]) {
  return list(days.map((d, i) => (days[i + 1]?.slice(0, 7) === d.slice(0, 7) ? String(Number(d.slice(8))) : dayMonth(d))));
}
export const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
