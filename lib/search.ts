// Historical search over the AI descriptions (works while cameras are off). Server-side only.
import { prisma } from "@/lib/prisma";
import * as vdb from "@/lib/videodb";

export interface Hit {
  streamId: string;
  cameraName: string;
  start: number; // unix seconds
  end: number;
  text: string;
  score: number | null;
}

/** How many results to ask VideoDB for before filtering by time and paging. */
const FETCH = 60;

export async function runSearch(opts: {
  q: string;
  cameraId?: string;
  from?: Date | null;
  to?: Date | null;
}): Promise<Hit[]> {
  // Every VideoDB stream we have used, mapped to its camera (a camera gets a new stream after a fresh reconnect).
  const cameras = await prisma.camera.findMany({
    select: {
      id: true,
      name: true,
      videodbStreamId: true,
      streamSessions: { select: { videodbStreamId: true }, distinct: ["videodbStreamId"] },
    },
  });
  const streamToCamera = new Map<string, { id: string; name: string }>();
  for (const c of cameras) {
    const ids = [c.videodbStreamId, ...c.streamSessions.map((s) => s.videodbStreamId)];
    for (const id of ids) if (id) streamToCamera.set(id, { id: c.id, name: c.name });
  }

  let raw: vdb.SearchHit[];
  if (opts.cameraId) {
    const streams = [...streamToCamera.entries()].filter(([, c]) => c.id === opts.cameraId).map(([s]) => s);
    const lists = await Promise.all(streams.map((s) => vdb.searchCamera(s, opts.q, { limit: FETCH })));
    raw = lists.flat();
  } else {
    raw = await vdb.searchAll(opts.q, { limit: FETCH });
  }

  const fromS = opts.from ? opts.from.getTime() / 1000 : -Infinity;
  const toS = opts.to ? opts.to.getTime() / 1000 : Infinity;

  return raw
    .filter((h) => h.end >= fromS && h.start <= toS)
    .map((h) => ({
      streamId: h.streamId,
      // Streams not linked to a current camera (e.g. the old Site 1 prototype) keep VideoDB's name.
      cameraName: streamToCamera.get(h.streamId)?.name ?? h.streamName ?? "Unknown camera",
      start: h.start,
      end: h.end,
      text: h.text,
      score: h.score,
    }))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0)); // best match first
}
