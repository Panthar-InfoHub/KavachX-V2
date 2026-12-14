// VideoDB connection layer (server-side only — never import from a "use client" file).
// VideoDB's Node SDK has no live-stream support, so these call the REST API directly.
// Endpoints mapped from the official Python SDK (videodb 0.5.4: rtstream.py, collection.py, client.py).

import { describePrompt } from "./prompts";

// Wording helpers live in lib/prompts.ts (the browser uses them for the rule preview).
export { describePrompt, strictRule } from "./prompts";

const API = "https://api.videodb.io";
const COLLECTION = "default";

/** Seconds of video per AI description. */
export const DESCRIBE_EVERY_SECONDS = 10;
/** Frames the AI looks at in each window. */
const FRAMES_PER_WINDOW = 5;

// ---------- low-level request ----------

type Json = Record<string, unknown>;

/** Users only ever see "Kavach AI": swaps the provider's name out of any message, including the API's own text. */
export function brand(message: string): string {
  return message.replace(/video\s?db/gi, "Kavach AI");
}

export class VideoDBError extends Error {
  constructor(message: string, public status?: number) {
    super(brand(message));
    this.name = "VideoDBError";
  }
}

function apiKey(): string {
  const key = process.env.VIDEODB_API_KEY;
  if (!key) throw new VideoDBError("AI service key is not set");
  return key;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Calls VideoDB and returns the `data` part of its reply. Waits for slow ("processing") jobs. */
async function call<T = Json>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: { body?: Json; params?: Record<string, string | number | undefined>; timeoutMs?: number } = {}
): Promise<T> {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(options.params ?? {})) {
    if (v !== undefined) url.searchParams.set(k, String(v));
  }

  const res = await fetch(url, {
    method,
    headers: {
      "x-access-token": apiKey(),
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
    // Optional time limit, so a slow reply can't hold a page open (e.g. the credit box).
    signal: options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : undefined,
  }).catch((e: Error) => {
    if (e.name === "TimeoutError") throw new VideoDBError("took too long to reply");
    throw e;
  });

  let json: Json;
  try {
    json = (await res.json()) as Json;
  } catch {
    throw new VideoDBError(`request failed (HTTP ${res.status})`, res.status);
  }

  if (!res.ok || json.success === false) {
    const msg = (json.message as string) ?? `HTTP ${res.status}`;
    throw new VideoDBError(`request failed (${msg})`, res.status);
  }

  // Some jobs reply "processing" with an output_url to poll.
  if (json.status === "processing" || json.status === "in progress") {
    const outputUrl = (json.data as Json | undefined)?.output_url as string | undefined;
    if (outputUrl) return pollOutput<T>(outputUrl);
  }

  return (json.data ?? json) as T;
}

async function pollOutput<T>(outputUrl: string, maxMs = 60_000): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < maxMs) {
    await sleep(3000);
    const res = await fetch(outputUrl, {
      headers: { "x-access-token": apiKey() },
      cache: "no-store",
    });
    const json = (await res.json()) as Json;
    if (json.status === "processing" || json.status === "in progress") continue;
    const out = (json.response as Json | undefined) ?? json;
    if (out.success === false) throw new VideoDBError(`job failed (${out.message})`);
    return (out.data ?? out) as T;
  }
  throw new VideoDBError("job timed out");
}

// ---------- camera address ----------

/** rtsp://videodb:<password>@<VM>:8554/<site>/<channel> — the address VideoDB pulls video from. */
export function cameraRtspUrl(mediamtxPath: string): string {
  const base = process.env.VM_RTSP_BASE; // e.g. rtsp://8.231.68.31:8554
  const password = process.env.MEDIAMTX_VIDEO_PASSWORD;
  if (!base || !password) {
    throw new VideoDBError("VM_RTSP_BASE or MEDIAMTX_VIDEO_PASSWORD is not set");
  }
  const u = new URL(`${base.replace(/\/$/, "")}/${mediamtxPath}`);
  u.username = "videodb";
  u.password = password; // URL() encodes special characters
  return u.toString();
}

// ---------- types ----------

export type StreamStatus = "connected" | "stopped" | string;

export interface StreamInfo {
  id: string;
  name: string | null;
  status: StreamStatus;
}

export interface Description {
  start: number; // unix seconds
  end: number; // unix seconds
  text: string;
}

export interface SearchHit {
  streamId: string;
  streamName: string | null;
  start: number;
  end: number;
  text: string;
  score: number | null;
}

export interface Clip {
  streamUrl: string;
  playerUrl: string;
}

// ---------- live stream ----------

/** Registers a camera with VideoDB (recording stored, so we can clip and search later). Starts it. */
export async function connectCamera(mediamtxPath: string, name: string): Promise<StreamInfo> {
  const d = await call<Json>("POST", "rtstream", {
    body: {
      collection_id: COLLECTION,
      url: cameraRtspUrl(mediamtxPath),
      name,
      media_types: ["video"],
      store: true,
    },
  });
  return toStreamInfo(d);
}

export async function getStream(streamId: string): Promise<StreamInfo> {
  return toStreamInfo(await call<Json>("GET", `rtstream/${streamId}`));
}

export async function startStream(streamId: string): Promise<void> {
  await call("PATCH", `rtstream/${streamId}/status`, { body: { action: "start" } });
}

export async function stopStream(streamId: string): Promise<void> {
  await call("PATCH", `rtstream/${streamId}/status`, { body: { action: "stop" } });
}

/** All streams in the account (to spot anything left running). */
export async function listStreams(): Promise<StreamInfo[]> {
  const d = await call<{ results?: Json[] }>("GET", "rtstream", {
    params: { collection_id: COLLECTION },
  });
  return (d.results ?? []).map(toStreamInfo);
}

function toStreamInfo(d: Json): StreamInfo {
  return {
    id: (d.id ?? d.rtstream_id) as string,
    name: (d.name as string) ?? null,
    status: (d.status as string) ?? "unknown",
  };
}

// ---------- AI descriptions (scene index) ----------

/** Starts AI descriptions every 10 s with our prompt. Returns the description (index) ID. */
export async function startDescriptions(streamId: string, prompt: string): Promise<string> {
  const d = await call<Json>("POST", `rtstream/${streamId}/index/scene`, {
    body: {
      extraction_type: "time",
      extraction_config: { time: DESCRIBE_EVERY_SECONDS, frame_count: FRAMES_PER_WINDOW },
      prompt,
      model_config: {},
      name: "kavach-descriptions",
    },
  });
  const id = d.rtstream_index_id as string | undefined;
  if (!id) throw new VideoDBError("did not return a description ID");
  return id;
}

export async function resumeDescriptions(streamId: string, indexId: string): Promise<void> {
  await call("PATCH", `rtstream/${streamId}/index/scene/${indexId}/status`, {
    body: { action: "start" },
  });
}

export async function stopDescriptions(streamId: string, indexId: string): Promise<void> {
  await call("PATCH", `rtstream/${streamId}/index/scene/${indexId}/status`, {
    body: { action: "stop" },
  });
}

/** Every description job on a stream, with its status ("running", "stopped" …). */
export async function listDescriptions(streamId: string): Promise<{ id: string; status: string }[]> {
  const d = await call<{ scene_indexes?: Json[] }>("GET", `rtstream/${streamId}/index/scene`);
  return (d.scene_indexes ?? [])
    .map((i) => ({
      id: (i.rtstream_index_id ?? i.scene_index_id ?? i.id) as string,
      status: String(i.status ?? "unknown"),
    }))
    .filter((i) => i.id);
}

/** Stops a stream completely: every description job that isn't stopped, then the stream itself. */
export async function stopEverything(streamId: string): Promise<void> {
  for (const i of await listDescriptions(streamId)) {
    if (i.status !== "stopped") await stopDescriptions(streamId, i.id).catch(() => {});
  }
  await stopStream(streamId);
}

/** Descriptions from the last `withinSeconds` seconds, newest first. */
export async function latestDescriptions(
  streamId: string,
  indexId: string,
  withinSeconds = 120
): Promise<Description[]> {
  const now = Math.floor(Date.now() / 1000);
  const d = await call<{ scene_index_records?: Json[] }>(
    "GET",
    `rtstream/${streamId}/index/scene/${indexId}`,
    { params: { page: 1, page_size: 100, start: now - withinSeconds, end: now } }
  );
  return (d.scene_index_records ?? [])
    .map((r) => ({
      start: Number(r.start),
      end: Number(r.end),
      text: String(r.description ?? r.text ?? ""),
    }))
    .sort((a, b) => b.start - a.start);
}

/** The newest description, or null if none in the last `withinSeconds` (stalled or just started). */
export async function latestDescription(
  streamId: string,
  indexId: string,
  withinSeconds = 120
): Promise<Description | null> {
  return (await latestDescriptions(streamId, indexId, withinSeconds))[0] ?? null;
}

// ---------- on / off (used by the Cameras page in Phase 6) ----------

/**
 * Turns a camera's AI on. Reuses its existing VideoDB stream if it has one,
 * otherwise connects a fresh one. Returns the IDs to save on the Camera row.
 */
export async function turnOn(camera: {
  name: string;
  mediamtxPath: string;
  aiInstructions: string;
  videodbStreamId?: string | null;
  videodbDescriptionId?: string | null;
}): Promise<{ streamId: string; descriptionId: string }> {
  let streamId = camera.videodbStreamId ?? null;
  if (streamId) {
    await startStream(streamId);
  } else {
    streamId = (await connectCamera(camera.mediamtxPath, camera.name)).id;
  }

  let descriptionId = camera.videodbDescriptionId ?? null;
  if (descriptionId) {
    await resumeDescriptions(streamId, descriptionId);
  } else {
    descriptionId = await startDescriptions(streamId, describePrompt(camera.aiInstructions));
  }
  return { streamId, descriptionId };
}

/** Turns a camera's AI off (descriptions first, then the stream). Keeps going if one step fails. */
export async function turnOff(streamId: string, descriptionId?: string | null): Promise<void> {
  const errors: string[] = [];
  if (descriptionId) {
    await stopDescriptions(streamId, descriptionId).catch((e) => errors.push(String(e)));
  }
  await stopStream(streamId).catch((e) => errors.push(String(e)));
  if (errors.length) throw new VideoDBError(errors.join(" | "));
}

/** Short status for the health check and the Cameras page. */
export async function getStatus(streamId: string, descriptionId?: string | null) {
  const stream = await getStream(streamId);
  const latest = descriptionId ? await latestDescription(streamId, descriptionId) : null;
  return {
    streamStatus: stream.status,
    lastDescriptionAt: latest ? new Date(latest.end * 1000) : null,
    lastDescription: latest?.text ?? null,
  };
}

// ---------- clips ----------

/** A playable clip for a time window (unix seconds). Needs store: true (set in connectCamera). */
export async function getClip(streamId: string, start: number, end: number): Promise<Clip> {
  const d = await call<Json>("GET", `rtstream/${streamId}/stream`, {
    params: { start: Math.floor(start), end: Math.ceil(end) },
  });
  return { streamUrl: d.stream_url as string, playerUrl: d.player_url as string };
}

/**
 * Turns a clip (its .m3u8 stream link) into one MP4 file and returns a temporary download link.
 * Takes ~10 s for a short clip (tested 14 Dec: 11 s clip → 0.5 MB MP4 in 9 s).
 */
export async function downloadMp4(streamUrl: string, name: string): Promise<string> {
  const d = await call<Json>("POST", "download", { body: { stream_link: streamUrl, name } });
  const url = (d.download_url as string | undefined) ?? undefined;
  if (!url) throw new VideoDBError("did not return a download link for the clip");
  return url;
}

// ---------- search ----------

function toHits(results: Json[] | undefined, fallbackStreamId?: string): SearchHit[] {
  return (results ?? []).map((r) => ({
    streamId: (r.rtstream_id ?? r.id ?? fallbackStreamId) as string,
    streamName: (r.rtstream_name as string) ?? null,
    start: Number(r.start),
    end: Number(r.end),
    text: String(r.text ?? ""),
    score: r.score == null ? null : Number(r.score),
  }));
}

/** Search one camera's past descriptions. */
export async function searchCamera(
  streamId: string,
  query: string,
  opts: { descriptionId?: string; limit?: number } = {}
): Promise<SearchHit[]> {
  const body: Json = { query };
  if (opts.descriptionId) body.scene_index_id = opts.descriptionId;
  if (opts.limit) body.result_threshold = opts.limit;
  const d = await call<{ results?: Json[] }>("POST", `rtstream/${streamId}/search`, { body });
  return toHits(d.results, streamId);
}

/** Search all cameras' past descriptions. */
export async function searchAll(query: string, opts: { limit?: number } = {}): Promise<SearchHit[]> {
  const body: Json = { query };
  if (opts.limit) body.result_threshold = opts.limit;
  const d = await call<{ results?: Json[] }>(
    "POST",
    `rtstream/collection/${COLLECTION}/search`,
    { body }
  );
  return toHits(d.results);
}

// ---------- SOP rules (events + alerts) ----------

/** Creates an event (the strict rule wording). Returns its ID. */
export async function createEvent(strictText: string, label: string): Promise<string> {
  const ev = await call<Json>("POST", "rtstream/event", {
    body: { event_prompt: strictText, label },
  });
  const eventId = ev.event_id as string | undefined;
  if (!eventId) throw new VideoDBError("did not return an event ID");
  return eventId;
}

/**
 * Creates a rule in VideoDB: an event (the strict wording) plus an alert on the
 * camera's descriptions that calls our webhook. Returns both IDs.
 */
export async function createRule(args: {
  streamId: string;
  descriptionId: string;
  strictText: string;
  label: string;
  callbackUrl: string;
}): Promise<{ eventId: string; alertId: string }> {
  const eventId = await createEvent(args.strictText, args.label);
  const alertId = await attachAlert(args.streamId, args.descriptionId, eventId, args.callbackUrl);
  return { eventId, alertId };
}

/** Attaches an existing event to a camera's descriptions (also used after a fresh reconnect). */
export async function attachAlert(
  streamId: string,
  descriptionId: string,
  eventId: string,
  callbackUrl: string
): Promise<string> {
  const al = await call<Json>("POST", `rtstream/${streamId}/index/${descriptionId}/alert`, {
    body: { event_id: eventId, callback_url: callbackUrl },
  });
  const alertId = al.alert_id as string | undefined;
  if (!alertId) throw new VideoDBError("did not return an alert ID");
  return alertId;
}

export async function pauseRule(streamId: string, descriptionId: string, alertId: string) {
  await call("PATCH", `rtstream/${streamId}/index/${descriptionId}/alert/${alertId}/status`, {
    body: { action: "disable" },
  });
}

export async function resumeRule(streamId: string, descriptionId: string, alertId: string) {
  await call("PATCH", `rtstream/${streamId}/index/${descriptionId}/alert/${alertId}/status`, {
    body: { action: "enable" },
  });
}

// ---------- account ----------

/** Account usage / credit (for the low-credit warning). Shape is passed through as-is. */
export async function getUsage(timeoutMs?: number): Promise<Json> {
  return call<Json>("GET", "billing/usage", { timeoutMs });
}
