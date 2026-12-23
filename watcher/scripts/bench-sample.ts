// Phase 8, step 1: picks test pictures from the VM's recordings (no AI calls, costs nothing).
// Spreads them evenly over everything recorded (day + night), same JPEG settings as the watcher.
// Run on the VM (watcher folder):  node scripts/bench-sample.ts [per camera = 100]
// Pictures go to ~/kavach/bench/pics/<site>_<ch>__<IST date_time>.jpg (already-taken times are skipped).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { BENCH_DIR, TEST_RULES, pathToPrefix } from "./bench-config.ts";

const perCamera = Number(process.argv[2] ?? 100);
const REC = "/var/lib/kavach/recordings";
const out = `${BENCH_DIR}/pics`;
mkdirSync(out, { recursive: true });

/** "2026-12-23_10-02-03-123456_+0530.mp4" → start time */
function startOf(file: string): Date | null {
  const m = file.match(/^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})-\d+_\+0530\.mp4$/);
  return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}+05:30`) : null;
}

const istName = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "");

for (const path of Object.keys(TEST_RULES)) {
  const dir = `${REC}/${path}`;
  if (!existsSync(dir)) {
    console.log(`${path}: no recordings`);
    continue;
  }
  // Finished segments only (the newest one is still being written).
  const files = readdirSync(dir).filter((f) => startOf(f)).sort().slice(0, -1);
  let made = 0;
  for (let i = 0; i < perCamera && files.length; i++) {
    const file = files[Math.floor((i * files.length) / perCamera)];
    const seconds = Math.max(1, Math.floor(Math.random() * 580));
    const at = new Date(startOf(file)!.getTime() + seconds * 1000);
    const target = `${out}/${pathToPrefix(path)}__${istName(at)}.jpg`;
    if (existsSync(target)) continue;
    try {
      execFileSync("ffmpeg", ["-loglevel", "error", "-ss", String(seconds), "-i", `${dir}/${file}`, "-frames:v", "1", "-q:v", "4", "-y", target]);
      if (existsSync(target) && statSync(target).size > 5_000) made++;
    } catch {
      // segment shorter than the offset or unreadable: skip
    }
  }
  console.log(`${path}: ${made} new picture(s) from ${files.length} recording file(s)`);
}
console.log(`Pictures in ${out}: ${readdirSync(out).filter((f) => f.endsWith(".jpg")).length}`);
