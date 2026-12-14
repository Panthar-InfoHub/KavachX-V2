// Applies lib/camera-instructions.ts to the cameras in the database.
// The AI only uses new instructions in a NEW description job, so this also clears each camera's
// description job: the next switch-on starts a fresh one (same video stream, active rules are
// re-attached automatically). Cameras must be OFF — switched-on cameras are skipped.
// Run (terminal, app folder):  node --env-file=.env.local --import tsx scripts/update-camera-instructions.mts
import { prisma } from "../lib/prisma";
import { CAMERA_INSTRUCTIONS } from "../lib/camera-instructions";

for (const [path, text] of Object.entries(CAMERA_INSTRUCTIONS)) {
  const cam = await prisma.camera.findUnique({ where: { mediamtxPath: path } });
  if (!cam) {
    console.log(`${path}: no such camera — skipped`);
    continue;
  }
  if (cam.aiState === "on" || cam.aiState === "starting") {
    console.log(`${cam.name}: AI is ${cam.aiState} — switch it off first. Skipped.`);
    continue;
  }
  if (cam.aiInstructions === text && !cam.videodbDescriptionId) {
    console.log(`${cam.name}: already up to date`);
    continue;
  }
  await prisma.camera.update({
    where: { id: cam.id },
    data: { aiInstructions: text, videodbDescriptionId: null },
  });
  console.log(`${cam.name}: instructions updated — a fresh description job starts at the next switch-on`);
}
