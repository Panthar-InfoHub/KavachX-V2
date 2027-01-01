// Kavach X watcher — runs on the VM as systemd service kavach-watcher.
//   every 60 s: read /api/worker/config → start/stop camera loops (cameras On with engine WATCHER)
//   every 15 s: send queued descriptions to the app
//   every 60 s: heartbeat + AI usage counts
//   always:     small web endpoint for the app's search (server.ts)
// Start by hand (VM, watcher folder):  set -a; . /etc/kavach/watcher.env; set +a; node src/main.ts
import { appApi, type DescriptionOut } from "./app-api.ts";
import { GeminiProvider } from "./ai/gemini.ts";
import { aiFor } from "./ai/openai-camera.ts";
import { CameraWorker } from "./camera.ts";
import { settings } from "./settings.ts";
import { timingsText, withChoice } from "./smart.ts";
import { usage } from "./usage.ts";
import { log } from "./log.ts";
import { embedText, embedTexts } from "./ai/embed.ts";
import { startServer } from "./server.ts";

const ai = new GeminiProvider();
const workers = new Map<string, CameraWorker>();
let queue: DescriptionOut[] = [];
const MAX_QUEUE = 2_000;
let lastConfigOkAt = Date.now();

function enqueue(d: DescriptionOut) {
  queue.push(d);
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE); // app down for long: keep the newest
}

async function refreshConfig() {
  try {
    const cfg = await appApi.config();
    lastConfigOkAt = Date.now();
    const smart = withChoice(settings.smart, cfg.smart);
    if (timingsText(smart) !== timingsText(settings.smart)) log.info("watcher", `smart guard now: ${timingsText(smart)}`);
    settings.smart = smart;
    const wanted = new Map(cfg.cameras.filter((c) => c.isOn).map((c) => [c.id, c]));

    for (const [id, w] of workers) {
      const c = wanted.get(id);
      if (!c || c.mediamtxPath !== w.path) {
        w.stop();
        workers.delete(id);
      }
    }
    for (const [id, c] of wanted) {
      const w = workers.get(id);
      if (w) w.update(c);
      else {
        const nw = new CameraWorker(c, aiFor(c.mediamtxPath, ai), enqueue);
        workers.set(id, nw);
        nw.start();
      }
    }
  } catch (e) {
    log.error("app", `config failed: ${(e as Error).message}`);
    const downMin = (Date.now() - lastConfigOkAt) / 60_000;
    if (downMin >= settings.stopAfterAppDownMinutes && workers.size) {
      log.warn("app", `app unreachable for ${Math.round(downMin)} min, stopping all cameras`);
      for (const w of workers.values()) w.stop();
      workers.clear();
    }
  }
}

async function flush() {
  if (!queue.length) return;
  const batch = queue.splice(0, 100);
  // Meaning numbers for search. If this fails the descriptions are still saved (filled in later).
  const need = batch.filter((d) => !d.embedding);
  if (need.length) {
    try {
      const vectors = await embedTexts(need.map((d) => embedText(d)));
      need.forEach((d, i) => (d.embedding = vectors[i]));
    } catch (e) {
      log.warn("app", `embedding ${need.length} description(s) failed: ${(e as Error).message.slice(0, 200)}`);
    }
  }
  try {
    await appApi.descriptions(batch);
  } catch (e) {
    queue.unshift(...batch); // try again next time
    log.error("app", `sending ${batch.length} description(s) failed: ${(e as Error).message}`);
  }
}

async function heartbeat() {
  const counts = usage.take([...workers.keys()]);
  try {
    // A camera that was just stopped has no worker: its problem is left as it is.
    await appApi.heartbeat(counts.map((c) => ({ ...c, problem: workers.get(c.cameraId)?.problem })));
  } catch (e) {
    usage.giveBack(counts);
    log.error("app", `heartbeat failed: ${(e as Error).message}`);
  }
}

/** Runs fn now and then every `seconds`, never two at once. */
function every(seconds: number, fn: () => Promise<void>) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } finally {
      running = false;
    }
  };
  void tick();
  return setInterval(tick, seconds * 1000);
}

log.info(
  "watcher",
  `starting · app ${settings.appUrl} · model ${ai.model} (${settings.aiMediaResolution} detail, ${settings.aiThinking} thinking) · ` +
    `1 picture / ${settings.frameIntervalS} s · smart guard ${timingsText(settings.smart)}${settings.dryRun ? " · DRY RUN" : ""}`
);
if (settings.openAiCameras.length) {
  const at = (t: number) => (Number.isFinite(t) && t > 0 ? new Date(t).toISOString() : "always");
  log.info("watcher", `${settings.openAiModel} reads ${settings.openAiCameras.join(", ")} · from ${at(settings.openAiCamerasFrom)} until ${at(settings.openAiCamerasUntil)}${settings.openAiCameraKey ? "" : " · NO KEY: not used"}`);
}
const server = startServer();
const timers = [
  every(settings.configEveryS, refreshConfig),
  every(settings.flushEveryS, flush),
  every(settings.heartbeatEveryS, heartbeat),
];

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info("watcher", `${signal}: stopping`);
  timers.forEach(clearInterval);
  server.close();
  for (const w of workers.values()) w.stop();
  await Promise.race([Promise.all([flush(), heartbeat()]), new Promise((r) => setTimeout(r, 8_000))]);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
