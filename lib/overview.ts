// Numbers for the Overview page: the last 24 hours, hour by hour, per camera. Read-only.
import { prisma } from "@/lib/prisma";
import { clock } from "@/lib/when";

export type HourCell = {
  /** "17:00", India time. */
  from: string;
  to: string;
  /** Most people in one picture that hour; null = the AI read no pictures. */
  peak: number | null;
  alerts: number;
};
export type ActivityLane = { cameraId: string; camera: string; hours: HourCell[] };

const HOUR = 3_600_000;
// India is UTC+5:30, so its full hours fall on the UTC half hours.
const IST_SHIFT = 30 * 60_000;
const hourStart = (ms: number) => Math.floor((ms + IST_SHIFT) / HOUR) * HOUR - IST_SHIFT;

export async function lastDay(now: Date) {
  const first = hourStart(now.getTime()) - 23 * HOUR;
  const since = new Date(first);
  const [cameras, seen, alerts] = await Promise.all([
    prisma.camera.findMany({ select: { id: true, name: true }, orderBy: { channel: "asc" } }),
    // Columns hold UTC without a zone; shifted by 30 min so date_trunc cuts on India's full hours.
    prisma.$queryRaw<{ cameraId: string; hour: number; peak: number | null; pictures: number }[]>`
      SELECT "cameraId",
             extract(epoch FROM date_trunc('hour', "capturedAt" + interval '30 minutes'))::float8 AS hour,
             max("peopleCount")::int AS peak,
             count(*)::int AS pictures
      FROM "Description"
      WHERE "capturedAt" >= to_timestamp(${first / 1000}::float8) AT TIME ZONE 'UTC'
      GROUP BY 1, 2`,
    prisma.alert.findMany({ where: { type: "SOP", startTime: { gte: since } }, select: { cameraId: true, startTime: true } }),
  ]);

  const lanes: ActivityLane[] = cameras.map((c) => ({
    cameraId: c.id,
    camera: c.name,
    hours: Array.from({ length: 24 }, (_, i) => {
      const start = first + i * HOUR;
      const row = seen.find((s) => s.cameraId === c.id && Number(s.hour) * 1000 - IST_SHIFT === start);
      return {
        from: clock(new Date(start)),
        to: clock(new Date(start + HOUR)),
        peak: row ? (row.peak ?? 0) : null,
        alerts: alerts.filter((a) => a.cameraId === c.id && hourStart(a.startTime.getTime()) === start).length,
      };
    }),
  }));

  return {
    /** Cameras the AI watched at all in this time. */
    lanes: lanes.filter((l) => l.hours.some((h) => h.peak !== null || h.alerts > 0)),
    quiet: lanes.filter((l) => l.hours.every((h) => h.peak === null && h.alerts === 0)).map((l) => l.camera),
    alerts: alerts.length,
    pictures: seen.reduce((n, s) => n + s.pictures, 0),
  };
}
