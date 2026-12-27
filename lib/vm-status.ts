// Reads MediaMTX's status page on the VM (through Cloudflare Access) to see if a camera's video is live.
// Server-side only.
import { problemLine } from "@/lib/problems";

export interface PathItem {
  name: string;
  ready: boolean;
  inboundBytes: number;
  readyTime?: string | null;
}

export interface VideoCheck {
  ready: boolean;
  bytesGrowing: boolean;
  live: boolean;
  /** What is wrong, in words from lib/problems.ts (null = live). */
  problem: "video_server" | "camera_offline" | "video_stopped" | null;
  note: string | null;
}

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

/** All video paths on the VM right now. */
export async function fetchPaths(): Promise<PathItem[]> {
  const base = need("VM_STATUS_URL").replace(/\/$/, "");
  const basic = Buffer.from(`kavach-status:${need("MEDIAMTX_STATUS_PASSWORD")}`).toString("base64");

  const res = await fetch(`${base}/v3/paths/list`, {
    headers: {
      "CF-Access-Client-Id": need("CF_ACCESS_CLIENT_ID"),
      "CF-Access-Client-Secret": need("CF_ACCESS_CLIENT_SECRET"),
      Authorization: `Basic ${basic}`,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`VM status page: HTTP ${res.status}`);

  const json = (await res.json()) as { items?: PathItem[] };
  return json.items ?? [];
}

/**
 * Live = the path exists with ready: true AND inboundBytes grows between two reads.
 * gapMs: time between the two reads (10 s for the health check, shorter for the On button).
 */
export async function checkVideoLive(mediamtxPath: string, gapMs = 10_000): Promise<VideoCheck> {
  const bad = (ready: boolean, problem: NonNullable<VideoCheck["problem"]>): VideoCheck => ({
    ready,
    bytesGrowing: false,
    live: false,
    problem,
    note: problemLine(problem),
  });
  const read = async () => (await fetchPaths()).find((p) => p.name === mediamtxPath);

  let first: PathItem | undefined;
  try {
    first = await read();
  } catch (e) {
    console.error(`Video check: ${(e as Error).message}`);
    return bad(false, "video_server");
  }
  if (!first?.ready) return bad(false, "camera_offline");

  await new Promise((r) => setTimeout(r, gapMs));

  let second: PathItem | undefined;
  try {
    second = await read();
  } catch (e) {
    console.error(`Video check: ${(e as Error).message}`);
    return bad(true, "video_server");
  }
  if (!second?.ready || second.inboundBytes <= first.inboundBytes) return bad(!!second?.ready, "video_stopped");
  return { ready: true, bytesGrowing: true, live: true, problem: null, note: null };
}
