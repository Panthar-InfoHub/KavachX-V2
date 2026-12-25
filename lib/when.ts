// Dates and times as shown on screen: always India time, 24-hour clock (like the camera's own overlay).
const TZ = "Asia/Kolkata";

const fmt = (o: Intl.DateTimeFormatOptions, locale = "en-GB") =>
  new Intl.DateTimeFormat(locale, { timeZone: TZ, ...o });

const clockF = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const clockSecondsF = fmt({ hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const keyF = fmt({ year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA");
const shortDayF = fmt({ day: "numeric", month: "short" });
const dateF = fmt({ day: "numeric", month: "short", year: "numeric" });
const longDayF = fmt({ weekday: "long", day: "numeric", month: "long" });

/** "17:28" */
export const clock = (d: Date) => clockF.format(d);
/** "17:28:09" */
export const clockSeconds = (d: Date) => clockSecondsF.format(d);
/** "2026-12-23": same key = same day in India. */
export const dayKey = (d: Date) => keyF.format(d);
/** "23 Dec" */
export const shortDay = (d: Date) => shortDayF.format(d);
/** "23 Dec 2026" */
export const fullDate = (d: Date) => dateF.format(d);
/** "23 Dec 2026, 17:28" */
export const dateTime = (d: Date) => `${fullDate(d)}, ${clock(d)}`;

/** "Today", "Yesterday" or "Wednesday 23 December". */
export function dayLabel(d: Date, now: Date) {
  const key = dayKey(d);
  if (key === dayKey(now)) return "Today";
  if (key === dayKey(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return longDayF.format(d);
}

/** How far through its day (India time) a moment is, 0–100. */
export function dayPercent(d: Date) {
  const [h, m, s] = clockSeconds(d).split(":").map(Number);
  return ((h * 3600 + m * 60 + s) / 86_400) * 100;
}
