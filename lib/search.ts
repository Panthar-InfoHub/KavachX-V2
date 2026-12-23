// Historical search over the AI descriptions (works while cameras are off). Server-side only.
//   New-engine cameras: our own descriptions in Neon (lib/watcher-search.ts).
//   Classic cameras:    VideoDB's search over its scene index (as before).
import { prisma } from "@/lib/prisma";
import * as vdb from "@/lib/videodb";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { searchDescriptions } from "@/lib/watcher-search";

export interface Hit {
  /** "watcher" = our own data (clip cut on the VM); "videodb" = classic engine (clip from VideoDB). */
  kind: "watcher" | "videodb";
  cameraId: string | null;
  /** VideoDB stream id, or "watcher:<cameraId>" for our own data. */
  streamId: string;
  cameraName: string;
  start: number; // unix seconds
  end: number;
  text: string;
  score: number | null;
  /** New engine: the best-matching picture (unix s); Play clip shows 30 s around it. */
  bestAt?: number;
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
  const [cameras, master] = await Promise.all([
    prisma.camera.findMany({
      select: {
        id: true,
        name: true,
        aiEngine: true,
        videodbStreamId: true,
        streamSessions: { select: { videodbStreamId: true }, distinct: ["videodbStreamId"] },
      },
    }),
    getMasterEngine(),
  ]);
  const searched = cameras.filter((c) => !opts.cameraId || c.id === opts.cameraId);
  const watcherIds = searched.filter((c) => effectiveEngine(c, master) === "WATCHER").map((c) => c.id);
  const classicIds = new Set(searched.filter((c) => effectiveEngine(c, master) === "VIDEODB").map((c) => c.id));

  const [own, classic] = await Promise.all([
    searchDescriptions({ q: opts.q, cameraIds: watcherIds, from: opts.from, to: opts.to }),
    classicIds.size ? searchVideoDb(opts, cameras, classicIds) : Promise.resolve([]),
  ]);
  const ownHits: Hit[] = own.map((m) => ({
    kind: "watcher",
    cameraId: m.cameraId,
    streamId: `watcher:${m.cameraId}`,
    cameraName: m.cameraName,
    start: m.start,
    end: m.end,
    text: m.text,
    score: m.score,
    bestAt: m.bestAt,
  }));
  return [...ownHits, ...classic].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)); // best match first
}

/** Classic engine: VideoDB's search, for the cameras currently on it. */
async function searchVideoDb(
  opts: { q: string; cameraId?: string; from?: Date | null; to?: Date | null },
  cameras: { id: string; name: string; videodbStreamId: string | null; streamSessions: { videodbStreamId: string | null }[] }[],
  classicIds: Set<string>
): Promise<Hit[]> {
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
    .filter((h) => {
      const cam = streamToCamera.get(h.streamId);
      return !cam || classicIds.has(cam.id); // old prototype streams (no camera) still show
    })
    .map((h): Hit => ({
      kind: "videodb",
      cameraId: streamToCamera.get(h.streamId)?.id ?? null,
      streamId: h.streamId,
      // Streams not linked to a current camera (e.g. the old Site 1 prototype) keep VideoDB's name.
      cameraName: streamToCamera.get(h.streamId)?.name ?? h.streamName ?? "Unknown camera",
      start: h.start,
      end: h.end,
      text: h.text,
      score: h.score,
    }));
}
