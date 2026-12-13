// Phase 5 test: one camera, about 4 minutes, about $0.07. ALWAYS switches the camera off at the end.
// Run:  npx tsx scripts/test-videodb.ts
// Optional rule test: set TEST_WEBHOOK_URL in .env.local (e.g. a webhook.site address).
import { config } from "dotenv";
config({ path: ".env.local" });

import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../lib/generated/prisma/client";
import * as vdb from "../lib/videodb";

const CAMERA_PATH = "kavach-site2/ch8"; // ws reception (quieter)
const WATCH_SECONDS = 180;

const prisma = new PrismaClient({
  adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }),
});

let streamId: string | null = null;
let descriptionId: string | null = null;
let stopping = false;

const ist = (unixSec: number) =>
  new Date(unixSec * 1000).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function switchOff() {
  if (stopping || !streamId) return;
  stopping = true;
  console.log("\n■ Switching camera AI OFF …");
  try {
    await vdb.turnOff(streamId, descriptionId);
  } catch (e) {
    console.error("  ⚠ turnOff error:", (e as Error).message);
  }
  try {
    const s = await vdb.getStream(streamId);
    console.log(`  stream status now: ${s.status}`);
  } catch (e) {
    console.error("  ⚠ could not read status:", (e as Error).message);
  }
  await prisma.camera.update({
    where: { mediamtxPath: CAMERA_PATH },
    data: { isOn: false },
  });
}

process.on("SIGINT", async () => {
  await switchOff();
  process.exit(130);
});

async function main() {
  const cam = await prisma.camera.findUniqueOrThrow({ where: { mediamtxPath: CAMERA_PATH } });
  console.log(`Camera: ${cam.name} (${cam.mediamtxPath})`);

  console.log("\n1) Account usage");
  try {
    console.log(JSON.stringify(await vdb.getUsage(), null, 2).slice(0, 800));
  } catch (e) {
    console.log("  (could not read usage:", (e as Error).message, ")");
  }

  console.log("\n2) Connect camera + start descriptions (fresh)");
  const s = await vdb.connectCamera(cam.mediamtxPath, `${cam.name} (${cam.mediamtxPath})`);
  streamId = s.id;
  console.log(`  stream ${s.id} status=${s.status}`);
  if (s.status !== "connected") {
    await vdb.startStream(s.id);
    console.log(`  started → ${(await vdb.getStream(s.id)).status}`);
  }
  descriptionId = await vdb.startDescriptions(streamId, vdb.describePrompt(cam.aiInstructions));
  console.log(`  descriptions ${descriptionId}`);

  await prisma.camera.update({
    where: { id: cam.id },
    data: {
      videodbStreamId: streamId,
      videodbDescriptionId: descriptionId,
      isOn: true,
      lastOnAt: new Date(),
    },
  });
  console.log("  IDs saved on the camera row in Neon");

  // Optional rule test
  const webhook = process.env.TEST_WEBHOOK_URL;
  let alertId: string | null = null;
  if (webhook) {
    console.log("\n3) Create test rule → alerts go to TEST_WEBHOOK_URL");
    const typed = "a person is standing at the reception desk";
    const r = await vdb.createRule({
      streamId,
      descriptionId,
      strictText: vdb.strictRule(typed),
      label: "test_person_at_desk",
      callbackUrl: webhook,
    });
    alertId = r.alertId;
    console.log(`  event ${r.eventId}, alert ${r.alertId}`);
  } else {
    console.log("\n3) Rule test skipped (no TEST_WEBHOOK_URL)");
  }

  console.log(`\n4) Watching descriptions for ${WATCH_SECONDS / 60} minutes …`);
  const seen = new Set<number>();
  const t0 = Date.now();
  while (Date.now() - t0 < WATCH_SECONDS * 1000) {
    await sleep(15_000);
    const list = await vdb.latestDescriptions(streamId, descriptionId, 300);
    const fresh = list.filter((d) => !seen.has(d.start)).reverse();
    for (const d of fresh) {
      seen.add(d.start);
      console.log(`  [${ist(d.start)}–${ist(d.end)}] ${d.text}`);
    }
    if (!fresh.length) console.log(`  … ${Math.round((Date.now() - t0) / 1000)} s, no new description yet`);
  }
  if (!seen.size) console.log("  ⚠ No descriptions arrived — check the camera is live on the VM.");

  if (alertId) {
    await vdb.pauseRule(streamId, descriptionId, alertId);
    console.log("\n  test rule paused");
  }

  console.log("\n5) Clip of the last 30 s");
  const now = Math.floor(Date.now() / 1000);
  try {
    const clip = await vdb.getClip(streamId, now - 40, now - 10);
    console.log(`  player: ${clip.playerUrl}`);
  } catch (e) {
    console.log("  ⚠ clip error:", (e as Error).message);
  }

  console.log('\n6) Search this camera: "person at the desk"');
  try {
    const hits = await vdb.searchCamera(streamId, "person at the desk", { limit: 3 });
    for (const h of hits) console.log(`  [${ist(h.start)}] score=${h.score} ${h.text}`);
    if (!hits.length) console.log("  (no hits)");
  } catch (e) {
    console.log("  ⚠ search error:", (e as Error).message);
  }
}

main()
  .catch((e) => console.error("\n✖ Test failed:", (e as Error).message))
  .finally(async () => {
    await switchOff();
    await prisma.$disconnect();
    console.log("\nDone. Camera AI is OFF.");
  });
