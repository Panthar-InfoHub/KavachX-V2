// All watcher settings. Secrets come from /etc/kavach/watcher.env (loaded by systemd);
// everything else has a sensible default and can be overridden in the same file.

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set (see /etc/kavach/watcher.env)`);
  return v;
}

function num(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number, got "${v}"`);
  return n;
}

/** A moment, e.g. 2027-01-02T00:00:00+05:30. */
function time(name: string, fallback: number): number {
  const v = process.env[name];
  if (!v) return fallback;
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new Error(`${name} must be a date and time, got "${v}"`);
  return t;
}

function str(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

export const settings = {
  appUrl: need("APP_URL").replace(/\/$/, ""),
  workerToken: need("WORKER_TOKEN"),

  // AI login. "vertex" (default) = Google Cloud Vertex AI / Agent Platform, pay as you go on the
  // project's billing account; on the VM it logs in as the VM's own service account (no key).
  // "gemini-api" = AI Studio API key (prepaid credits) in GEMINI_API_KEY.
  aiBackend: str("AI_BACKEND", "vertex") as "vertex" | "gemini-api",
  googleProject: str("GOOGLE_CLOUD_PROJECT", "edge-backend-503909"),
  googleLocation: str("GOOGLE_CLOUD_LOCATION", "global"),
  geminiApiKey: process.env.AI_BACKEND === "gemini-api" ? need("GEMINI_API_KEY") : "",

  /** DRY_RUN=1: take pictures and run the motion check, but never call the AI (costs nothing). */
  dryRun: process.env.DRY_RUN === "1",

  // Video on this VM
  rtspBase: str("RTSP_BASE", "rtsp://127.0.0.1:8554"),
  ffmpegPath: str("FFMPEG_PATH", "ffmpeg"),
  /** One picture every N seconds per camera. */
  frameIntervalS: num("FRAME_INTERVAL_S", 10),

  // Motion check (small grey copy of the picture compared with the last picture sent to the AI)
  /** A pixel counts as changed when its grey level moved more than this (0–255). */
  motionPixelDiff: num("MOTION_PIXEL_DIFF", 25),
  /** Send to the AI when at least this share of pixels changed (0.005 = 0.5 %). */
  motionMinChanged: num("MOTION_MIN_CHANGED", 0.005),
  /** Ignore this top share of the picture (the camera's clock text changes every second). */
  motionIgnoreTop: num("MOTION_IGNORE_TOP", 0.12),
  /** Smart guard (smart.ts): how often a changed picture goes to the AI. Only until the app sends its own choice
   *  (Control Room), which main.ts puts here. */
  smart: {
    on: process.env.SMART_GUARD !== "0",
    bigGapS: num("SMART_BIG_S", 20),
    smallGapS: num("SMART_SMALL_S", 60),
    bigShare: num("SMART_BIG_SHARE", 0.1),
  },
  /** Send one picture at least this often even if nothing changed (so search knows it was empty). */
  forceSendMinutes: num("FORCE_SEND_MINUTES", 10),

  // AI
  aiModel: str("AI_MODEL", "gemini-3.1-flash-lite"),
  /** low | medium | high — picture detail sent to the AI (more detail = more input tokens). */
  aiMediaResolution: str("AI_MEDIA_RESOLUTION", "medium"),
  /** minimal | low | medium | high */
  aiThinking: str("AI_THINKING", "minimal"),
  /** AI_SHORT_ANSWER=1: one-sentence descriptions (cheaper; Phase 8 benchmark decides). */
  aiShortAnswer: process.env.AI_SHORT_ANSWER === "1",
  aiTimeoutMs: num("AI_TIMEOUT_MS", 20_000),
  /** USD per 1 million tokens (check the provider's price page when changing models). */
  aiPriceInputPerM: num("AI_PRICE_INPUT_PER_M", 0.25),
  aiPriceOutputPerM: num("AI_PRICE_OUTPUT_PER_M", 1.5),
  /** Safety cap: AI calls per camera per day (IST). */
  dailyCapPerCamera: num("DAILY_CAP_PER_CAMERA", 5000),

  // Business reports (words only; the app calculates every number)
  writeModel: str("WRITE_MODEL", "gemini-3.5-flash"),
  writeTimeoutMs: num("WRITE_TIMEOUT_MS", 80_000),
  // Business chat: quick answers (two short calls per question)
  chatModel: str("CHAT_MODEL", "gemini-3.1-flash-lite"),
  chatTimeoutMs: num("CHAT_TIMEOUT_MS", 20_000),
  /** The whole chat: "openai" (needs OPENAI_API_KEY), or "gemini" to switch back by hand (WRITE_MODEL, CHAT_MODEL). */
  chatProvider: str("CHAT_PROVIDER", "openai") as "openai" | "gemini",
  openAiKey: str("OPENAI_API_KEY", ""),
  openAiModel: str("OPENAI_MODEL", "gpt-6-luna"),
  /** One try. The app waits 25 s for both tries, and 110 s when a photo or PDF is read. */
  openAiTimeoutMs: num("OPENAI_TIMEOUT_MS", 9_000),
  openAiFileTimeoutMs: num("OPENAI_FILE_TIMEOUT_MS", 50_000),

  // Cameras that OpenAI reads instead of Gemini, for a set time (ai/openai-camera.ts). Its own key, so that the
  // cameras cannot use up the chat's money and their cost can be seen apart.
  openAiCameraKey: str("OPENAI_CAMERA_KEY", ""),
  /** Camera paths with a comma between them; empty = none. */
  openAiCameras: str("OPENAI_CAMERAS", "").split(",").map((p) => p.trim()).filter(Boolean),
  openAiCamerasFrom: time("OPENAI_CAMERAS_FROM", 0),
  openAiCamerasUntil: time("OPENAI_CAMERAS_UNTIL", Infinity),
  openAiCameraTimeoutMs: num("OPENAI_CAMERA_TIMEOUT_MS", 12_000),

  // Search (Phase 7)
  embedModel: str("EMBED_MODEL", "gemini-embedding-2"),
  embedDims: num("EMBED_DIMS", 768),
  /** Small web endpoint for the app (embed a question, cut a search clip), reached via the Cloudflare tunnel. */
  workerPort: num("WORKER_PORT", 8787),

  // Alerts (Phase 5)
  /** MediaMTX playback server on this VM (cuts recordings into MP4). */
  playbackUrl: str("PLAYBACK_URL", "http://127.0.0.1:9996"),
  /** A rule must be hit in this many analysed pictures in a row before an alert is raised. */
  hitsInARow: num("HITS_IN_A_ROW", 2),
  /** Two hits count as "in a row" only if they are at most this many seconds apart. */
  hitWindowS: num("HIT_WINDOW_S", 60),
  /** Clip = this many seconds before the first hit … after it. */
  clipBeforeS: num("CLIP_BEFORE_S", 15),
  clipAfterS: num("CLIP_AFTER_S", 15),
  // R2 (token kavach-vm, bucket kavach-clips only). Needed only to upload alert clips.
  r2AccountId: str("R2_ACCOUNT_ID", ""),
  r2AccessKeyId: str("R2_ACCESS_KEY_ID", ""),
  r2SecretAccessKey: str("R2_SECRET_ACCESS_KEY", ""),
  r2Bucket: str("R2_BUCKET", "kavach-clips"),

  // Talking to the app
  configEveryS: num("CONFIG_EVERY_S", 60),
  heartbeatEveryS: num("HEARTBEAT_EVERY_S", 60),
  flushEveryS: num("FLUSH_EVERY_S", 15),
  /** If the app can't be reached for this long, stop all cameras (no AI spend without control). */
  stopAfterAppDownMinutes: num("STOP_AFTER_APP_DOWN_MINUTES", 30),
};
