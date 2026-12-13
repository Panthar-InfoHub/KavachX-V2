// Reads MediaMTX's status page on the VM (through Cloudflare Access) to see if a camera's video is live.
// Server-side only.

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
  let first: PathItem | undefined;
  try {
    first = (await fetchPaths()).find((p) => p.name === mediamtxPath);
  } catch (e) {
    return { ready: false, bytesGrowing: false, live: false, note: `Cannot reach VM: ${(e as Error).message}` };
  }
  if (!first) {
    return { ready: false, bytesGrowing: false, live: false, note: "Camera is not connected to the VM" };
  }
  if (!first.ready) {
    return { ready: false, bytesGrowing: false, live: false, note: "Camera video is not ready on the VM" };
  }

  await new Promise((r) => setTimeout(r, gapMs));

  let second: PathItem | undefined;
  try {
    second = (await fetchPaths()).find((p) => p.name === mediamtxPath);
  } catch (e) {
    return { ready: true, bytesGrowing: false, live: false, note: `Cannot reach VM: ${(e as Error).message}` };
  }
  const growing = !!second && second.ready && second.inboundBytes > first.inboundBytes;
  return {
    ready: !!second?.ready,
    bytesGrowing: growing,
    live: growing,
    note: growing ? null : "Camera video has stopped flowing (no new data)",
  };
}
