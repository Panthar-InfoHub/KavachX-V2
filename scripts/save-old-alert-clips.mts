// One-time job: saves the clips of all existing alerts to Cloudflare R2.
// Safe to run again — alerts that already have a saved clip are skipped.
// Run (terminal, app folder):  node --env-file=.env.local --import tsx scripts/save-old-alert-clips.mts
import { prisma } from "../lib/prisma";
import { saveMissingAlertClips } from "../lib/clip-store";

let total = 0;
const failed: string[] = [];
for (;;) {
  const before = await prisma.alert.count({ where: { clipUrl: { not: null }, storedClipId: null } });
  if (before === 0) break;
  const r = await saveMissingAlertClips(10);
  total += r.saved;
  failed.push(...r.failed);
  console.log(`saved ${r.saved}, failed ${r.failed.length}, still missing ${before - r.saved}`);
  if (r.saved === 0) break; // only failures left — stop instead of looping
}

const left = await prisma.alert.count({ where: { clipUrl: { not: null }, storedClipId: null } });
console.log(`Done. Saved ${total} clip(s). Alerts with a clip not saved: ${left}.`);
for (const f of failed) console.log("  failed:", f);
