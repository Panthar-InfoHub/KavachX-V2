import { BUSINESS } from "./business";
import { clock12, duration, hourRange } from "./format";
import type { ReportData } from "./summary";

/** Simple targets worked out from this report's own figures. */
export function targets(d: ReportData): string[][] {
  const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);
  const aDay = d.kind === "daily" ? "" : " a day";
  return d.areas.flatMap((a) => {
    const rows: string[][] = [];
    const name = a.area.name;
    const ready = a.times.steady ?? a.times.first;
    if (a.area.kind === "desk") {
      if (a.perDay.empty >= 10) rows.push([`${name}: desk empty`, `${duration(a.perDay.empty)}${aDay}`, `under ${round5(a.perDay.empty / 2)} min`]);
      const worst = [...a.hours].sort((x, y) => y.empty - x.empty)[0];
      if (worst.empty >= 5) rows.push([`${name}: desk empty, ${hourRange(worst.hour)}`, duration(worst.empty), `under ${round5(worst.empty / 3)} min`]);
      if (a.perDay.crowd >= 20) rows.push([`${name}: 3+ customers at once`, `${duration(a.perDay.crowd)}${aDay}`, `under ${duration(round5(a.perDay.crowd * 0.75))}`]);
      if (ready && a.times.first) {
        const goal = Math.floor((Math.min(ready.at, a.times.first.at) - 5) / 15) * 15;
        rows.push([`${name}: desk staffed from`, clock12(ready.at), clock12(goal)]);
      }
    } else {
      if (a.times.first && a.times.first.at > BUSINESS.openHour * 60 + 5) rows.push([`${name}: someone on the floor from`, clock12(a.times.first.at), clock12(BUSINESS.openHour * 60)]);
      // No target for the bikes: that figure is a minimum (short moments are left out).
      if (d.alertCount) rows.push(["Alerts checked", `${d.alerts.reduce((n, x) => n + x.correct + x.wrong, 0)} of ${d.alertCount}`, "all, every day"]);
    }
    return rows;
  });
}
