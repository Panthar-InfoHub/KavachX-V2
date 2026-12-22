// Cutting clips from this VM's recording (MediaMTX playback server) and storing them in R2.
// Used by alerts (Phase 5) and search clips (Phase 7). All keys sit under watcher/ (deleted after 30 days).
import { putObject } from "./r2.ts";
import { settings } from "./settings.ts";

/** India time parts for file names: 2026-12-22 and 161830. */
export function istParts(d: Date): { day: string; time: string } {
  const iso = new Date(d.getTime() + 330 * 60_000).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 19).replaceAll(":", "") };
}

/** A time range of one camera's recording as MP4. */
export async function cutClip(path: string, start: Date, seconds: number): Promise<Uint8Array<ArrayBuffer>> {
  const url =
    `${settings.playbackUrl}/get?path=${encodeURIComponent(path)}` +
    `&start=${encodeURIComponent(start.toISOString())}&duration=${seconds}&format=mp4`;
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`clip from recording: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength < 10_000) throw new Error(`clip from recording is only ${bytes.byteLength} bytes`);
  return bytes;
}

/** Cuts a clip and uploads it to R2. Returns the key and size. */
export async function cutAndStore(path: string, start: Date, seconds: number, key: string) {
  const mp4 = await cutClip(path, start, seconds);
  await putObject(key, mp4, "video/mp4");
  return { key, bytes: mp4.byteLength };
}
