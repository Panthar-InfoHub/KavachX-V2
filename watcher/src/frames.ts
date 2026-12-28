// One long-running ffmpeg per camera: reads the camera from MediaMTX on this VM and writes one
// JPEG every N seconds to a pipe. Restarts by itself if ffmpeg exits or stops sending pictures.
import { spawn, type ChildProcess } from "node:child_process";
import { settings } from "./settings.ts";
import { log } from "./log.ts";

const SOI = Buffer.from([0xff, 0xd8]); // JPEG start
const EOI = Buffer.from([0xff, 0xd9]); // JPEG end
const MAX_BUFFER = 8 * 1024 * 1024;

export class FrameSource {
  private proc: ChildProcess | null = null;
  private buf: Buffer = Buffer.alloc(0);
  private stopped = true;
  private restartDelayMs = 2_000;
  private lastFrameAt = 0;
  private watchdog: NodeJS.Timeout | null = null;
  private restartTimer: NodeJS.Timeout | null = null;
  private readonly name: string;
  private readonly url: string;
  private readonly onFrame: (jpeg: Buffer, at: Date) => void;

  constructor(name: string, mediamtxPath: string, onFrame: (jpeg: Buffer, at: Date) => void) {
    this.name = name;
    this.url = `${settings.rtspBase}/${mediamtxPath}`;
    this.onFrame = onFrame;
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.spawn();
    // No picture for 3 intervals (+20 s for start-up) → ffmpeg is stuck: kill it, it restarts.
    const stallMs = settings.frameIntervalS * 3_000 + 20_000;
    this.watchdog = setInterval(() => {
      if (this.proc && Date.now() - this.lastFrameAt > stallMs) {
        log.warn(this.name, `no picture for ${Math.round((Date.now() - this.lastFrameAt) / 1000)} s, restarting ffmpeg`);
        this.proc.kill("SIGKILL");
      }
    }, 10_000);
  }

  stop() {
    this.stopped = true;
    if (this.watchdog) clearInterval(this.watchdog);
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.watchdog = this.restartTimer = null;
    this.proc?.kill("SIGTERM");
    this.proc = null;
  }

  private spawn() {
    const args = [
      "-hide_banner", "-loglevel", "error",
      "-rtsp_transport", "tcp",
      "-timeout", "10000000", // 10 s network timeout (microseconds)
      "-threads", "1",
      "-i", this.url,
      "-an",
      "-vf", `fps=1/${settings.frameIntervalS}`,
      "-q:v", "4",
      // One encoder thread: with more, ffmpeg holds every picture back until the next one is taken, so
      // pictures arrived (and were stamped) a whole interval late (measured 28 Dec: 11 s → 1 s).
      "-threads:v", "1",
      "-f", "image2pipe", "-c:v", "mjpeg",
      "pipe:1",
    ];
    const proc = spawn(settings.ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    this.proc = proc;
    this.buf = Buffer.alloc(0);
    this.lastFrameAt = Date.now();
    log.info(this.name, "ffmpeg started");

    proc.stdout!.on("data", (chunk: Buffer) => this.take(chunk));
    proc.stderr!.on("data", (d: Buffer) => log.warn(this.name, `ffmpeg: ${d.toString().trim().slice(0, 300)}`));
    proc.on("error", (e) => log.error(this.name, `ffmpeg could not start: ${e.message}`));
    proc.on("close", (code, signal) => {
      if (this.proc === proc) this.proc = null;
      if (this.stopped) return;
      log.warn(this.name, `ffmpeg exited (${signal ?? code}), restarting in ${this.restartDelayMs / 1000} s`);
      this.restartTimer = setTimeout(() => this.spawn(), this.restartDelayMs);
      this.restartDelayMs = Math.min(this.restartDelayMs * 2, 60_000);
    });
  }

  /** Cuts whole JPEGs out of the pipe. */
  private take(chunk: Buffer) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      const start = this.buf.indexOf(SOI);
      if (start < 0) {
        this.buf = Buffer.alloc(0);
        return;
      }
      const end = this.buf.indexOf(EOI, start + 2);
      if (end < 0) {
        if (start > 0) this.buf = this.buf.subarray(start);
        if (this.buf.length > MAX_BUFFER) this.buf = Buffer.alloc(0); // garbage, start over
        return;
      }
      const jpeg = Buffer.from(this.buf.subarray(start, end + 2));
      this.buf = this.buf.subarray(end + 2);
      this.lastFrameAt = Date.now();
      this.restartDelayMs = 2_000; // healthy again
      this.onFrame(jpeg, new Date());
    }
  }
}
