// Saving clips to Cloudflare R2 and finding saved ones. Server-side only.
//   Alert clips:  saved automatically when the alert arrives (webhook), retried by the health check.
//   Search clips: saved in the background the first time a clip is played.
// Flow: AI service makes an MP4 (~5–10 s) → we upload it to R2 → one StoredClip row.
// Plain separate writes only (the database's HTTP mode has no transactions).
import { prisma } from "@/lib/prisma";
import * as vdb from "@/lib/videodb";
import { putObject, publicUrl, r2Configured } from "@/lib/r2";

type Saved = { url: string; key: string };

/** A saved clip's public address (clips.kavachx.io/…). */
export function storedClipUrl(key: string): string {
  return publicUrl(key);
}

/** The .m3u8 link inside a saved alert link (older alerts saved a player link carrying it as ?url=). */
export function videoLink(saved: string | null): string | null {
  if (!saved) return null;
  try {
    const u = new URL(saved);
    const inner = u.searchParams.get("url");
    const src = inner ? new URL(inner) : u;
    return src.protocol === "https:" ? src.toString() : null;
  } catch {
    return null;
  }
}

/** Stream + window from a clip link like …/manifests/rts-…/<start µs>-<end µs>.m3u8 */
function windowOf(m3u8: string): { streamId: string; startS: number; endS: number } | null {
  const m = m3u8.match(/\/(rts-[0-9a-f-]+)\/(\d+)-(\d+)\.m3u8/i);
  if (!m) return null;
  return { streamId: m[1], startS: Math.floor(Number(m[2]) / 1e6), endS: Math.ceil(Number(m[3]) / 1e6) };
}

/** MP4 from the AI service → R2 → StoredClip row. Reuses the row if the same window was saved meanwhile. */
async function store(args: {
  m3u8: string;
  key: string;
  streamId: string;
  startS: number;
  endS: number;
  source: "alert" | "search";
}) {
  const link = await vdb.downloadMp4(args.m3u8, args.key.replace(/[^a-z0-9-]+/gi, "-"));
  const res = await fetch(link, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not fetch the MP4 (HTTP ${res.status})`);
  const body = await res.arrayBuffer();
  await putObject(args.key, body, "video/mp4");
  try {
    return await prisma.storedClip.create({
      data: {
        key: args.key,
        streamId: args.streamId,
        startS: args.startS,
        endS: args.endS,
        bytes: body.byteLength,
        source: args.source,
      },
    });
  } catch {
    // Someone saved the same window at the same moment — use theirs.
    return prisma.storedClip.findUniqueOrThrow({
      where: { streamId_startS_endS: { streamId: args.streamId, startS: args.startS, endS: args.endS } },
    });
  }
}

/** Saves an alert's clip (if not saved yet) and links it to the alert. */
export async function saveAlertClip(alertId: string): Promise<Saved | null> {
  if (!r2Configured()) return null;
  const alert = await prisma.alert.findUnique({ where: { id: alertId }, include: { storedClip: true } });
  if (!alert) return null;
  if (alert.storedClip) return { key: alert.storedClip.key, url: storedClipUrl(alert.storedClip.key) };

  const m3u8 = videoLink(alert.clipUrl);
  const win = m3u8 ? windowOf(m3u8) : null;
  if (!m3u8 || !win) return null; // no clip, or a link we can't read

  const clip =
    (await prisma.storedClip.findUnique({
      where: { streamId_startS_endS: { streamId: win.streamId, startS: win.startS, endS: win.endS } },
    })) ?? (await store({ m3u8, key: `alerts/${alert.id}.mp4`, ...win, source: "alert" }));

  // Alerts with the same window share one saved file.
  await prisma.alert.update({ where: { id: alert.id }, data: { storedClipId: clip.id } });
  return { key: clip.key, url: storedClipUrl(clip.key) };
}

/** A search clip saved earlier for exactly this window, or null. */
export async function findSearchClip(streamId: string, startS: number, endS: number): Promise<Saved | null> {
  if (!r2Configured()) return null;
  const clip = await prisma.storedClip.findUnique({
    where: { streamId_startS_endS: { streamId, startS, endS } },
  });
  return clip ? { key: clip.key, url: storedClipUrl(clip.key) } : null;
}

/** Saves a search clip (window in unix seconds, already padded), using the clip link we already have. */
export async function saveSearchClip(streamId: string, startS: number, endS: number, m3u8: string): Promise<void> {
  if (!r2Configured()) return;
  if (await findSearchClip(streamId, startS, endS)) return;
  await store({ m3u8, key: `search/${streamId}/${startS}-${endS}.mp4`, streamId, startS, endS, source: "search" });
}

/** Saves clips of alerts that don't have one yet (newest first). Used by the health check and the backfill script. */
export async function saveMissingAlertClips(limit = 5): Promise<{ saved: number; failed: string[] }> {
  if (!r2Configured()) return { saved: 0, failed: [] };
  const missing = await prisma.alert.findMany({
    where: { clipUrl: { not: null }, storedClipId: null },
    orderBy: { receivedAt: "desc" },
    take: limit,
    select: { id: true },
  });
  let saved = 0;
  const failed: string[] = [];
  for (const a of missing) {
    try {
      if (await saveAlertClip(a.id)) saved++;
    } catch (e) {
      failed.push(`${a.id}: ${(e as Error).message}`);
    }
  }
  return { saved, failed };
}
