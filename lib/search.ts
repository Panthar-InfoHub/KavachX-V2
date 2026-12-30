// Historical search over the AI descriptions (works while cameras are off). Server-side only.
//   New-engine cameras: our own descriptions in Neon (lib/watcher-search.ts).
//   Classic cameras:    VideoDB's search over its scene index (as before).
// Order (decided 28 Dec 2026): moments whose note clearly says it, then possible ones, then the most similar
// ones. Closeness in meaning is not accuracy ("seated at the desk near the motorcycles" came first for "sitting
// on the bike"), so notes are found by their words too and an AI judges what each one says (lib/search-judge.ts).
import { prisma } from "@/lib/prisma";
import * as vdb from "@/lib/videodb";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { isBikeContact, namesWho, notesSaying } from "@/lib/word-match";
import { judge, understand, type Verdict } from "@/lib/search-judge";
import { searchDescriptions } from "@/lib/watcher-search";

export type Match = "clear" | "possible" | "similar";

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
  match: Match;
  /** Seen in two notes in a row: more often right than a single note. */
  sure: boolean;
  /** New engine: the best-matching picture (unix s); Play clip shows 30 s around it. */
  bestAt?: number;
}

export type SearchResult = {
  hits: Hit[];
  /** false = the AI could not judge the notes just now, so nothing is known to match or not. */
  checked: boolean;
  /** More moments have these words than were judged: a date makes the search complete. */
  more: boolean;
};

/** How many results to ask VideoDB for before filtering by time and paging. */
const FETCH = 60;
/** Notes read for the word search, newest first. */
const WORD_NOTES = 2_000;
/** Moments found by their words that are judged (text only: about 1 cent for all of them). */
const JUDGED = 200;
/** Nearest notes in meaning, and how many moments the "similar" part shows at most. */
const NEAR_NOTES = 250;
const SIMILAR = 50;
/** Notes of one camera at most this far apart belong to the same moment (smart watching: a picture about every 60 s). */
const SAME_MOMENT_S = 75;

export async function runSearch(opts: {
  q: string;
  cameraId?: string;
  from?: Date | null;
  to?: Date | null;
}): Promise<SearchResult> {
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

  const [near, asked, classic] = await Promise.all([
    searchDescriptions({ q: opts.q, cameraIds: watcherIds, from: opts.from, to: opts.to, nearest: NEAR_NOTES }),
    // Without the words the search still works, on meaning alone.
    understand(opts.q).catch((e) => {
      console.error(`search words: ${(e as Error).message}`);
      return null;
    }),
    classicIds.size ? searchVideoDb(opts, cameras, classicIds) : Promise.resolve([]),
  ]);
  const words = asked?.words ?? [];
  const said = await notesSaying(words, watcherIds, { from: opts.from ?? new Date(0), to: opts.to ?? new Date(Date.now() + 86_400_000) }, WORD_NOTES, true);

  const names = new Map(cameras.map((c) => [c.id, c.name]));
  const byWords: Hit[] = [];
  for (const n of said) {
    // Newest first, so each note lies before the start of the moment it may belong to.
    const m = byWords.findLast((x) => x.cameraId === n.cameraId);
    if (m && m.start - n.at <= SAME_MOMENT_S) {
      m.start = n.at;
      if (n.twice && !m.sure) Object.assign(m, { sure: true, text: n.text, bestAt: n.at });
      continue;
    }
    byWords.push({
      kind: "watcher", cameraId: n.cameraId, streamId: `watcher:${n.cameraId}`, cameraName: names.get(n.cameraId) ?? "Camera",
      start: n.at, end: n.at, bestAt: n.at, text: n.text, score: null, match: "similar", sure: n.twice,
    });
  }
  byWords.sort(surestThenNewest);
  const judged = byWords.slice(0, JUDGED);

  const byMeaning: Hit[] = near
    .filter((m) => !judged.some((x) => x.cameraId === m.cameraId && m.start <= x.end + SAME_MOMENT_S && m.end >= x.start - SAME_MOMENT_S))
    .map((m) => ({
      kind: "watcher", cameraId: m.cameraId, streamId: `watcher:${m.cameraId}`, cameraName: m.cameraName,
      start: m.start, end: m.end, bestAt: m.bestAt, text: m.text, score: m.score, match: "similar", sure: m.end > m.start,
    }));

  // The same words often come back (an empty room at night): judge each text once.
  const all = [...judged, ...byMeaning, ...classic];
  const texts = [...new Set(all.map((h) => h.text))];
  const verdicts = await judge(opts.q, asked?.meaning ?? opts.q, texts);
  const verdictOf = new Map<string, Verdict | null>(texts.map((t, i) => [t, verdicts[i]]));

  // Someone at a bike (checked against the video, 28 Dec): two notes in a row that say it were right every
  // time, a single one was wrong too often to be called clear. The AI's verdict varies a little between runs, so
  // it cannot throw such a moment out: "possible" becomes clear, "no" becomes possible.
  const bike = isBikeContact(words);
  const proven = (h: Hit) => bike && h.sure && !namesWho(words) && judged.includes(h);
  const found: Hit[] = [];
  const similar: Hit[] = [];
  for (const h of all) {
    const v = verdictOf.get(h.text);
    if (v === "clear" ? !bike || h.sure : v === "possible" && proven(h)) found.push({ ...h, match: "clear" });
    else if (v === "clear" || v === "possible" || proven(h) || (!v && judged.includes(h))) found.push({ ...h, match: "possible" });
    else if (h.score !== null) similar.push(h);
  }
  found.sort((a, b) => Number(b.match === "clear") - Number(a.match === "clear") || surestThenNewest(a, b));
  similar.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return {
    hits: [...found, ...similar.slice(0, SIMILAR)],
    checked: !texts.length || verdicts.some((v) => v !== null),
    more: byWords.length > JUDGED,
  };
}

const surestThenNewest = (a: Hit, b: Hit) => Number(b.sure) - Number(a.sure) || (b.bestAt ?? b.start) - (a.bestAt ?? a.start);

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
      match: "similar",
      sure: h.end > h.start,
    }));
}
