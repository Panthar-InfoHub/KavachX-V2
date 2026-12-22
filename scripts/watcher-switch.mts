// Until the Settings page exists (Phase 6): put one camera on the new watcher engine and switch it
// on, or put it back (engine "follow master", off). The classic engine is not touched: it only acts
// on cameras whose AI state is on/starting, so a camera running on the classic engine is refused.
// Run (terminal, app folder):
//   node --env-file=.env.local --import tsx scripts/watcher-switch.mts on  kavach-site2/ch8
//   node --env-file=.env.local --import tsx scripts/watcher-switch.mts off kavach-site2/ch8
import { prisma } from "../lib/prisma";

const [action, path = "kavach-site2/ch8"] = process.argv.slice(2);
if (action !== "on" && action !== "off") throw new Error("usage: watcher-switch.mts on|off <mediamtx path>");

const cam = await prisma.camera.findUniqueOrThrow({ where: { mediamtxPath: path } });
if (cam.aiState === "on" || cam.aiState === "starting") {
  console.log(`${cam.name}: the classic AI is ${cam.aiState} — switch it off in the app first.`);
  process.exit(1);
}

await prisma.camera.update({
  where: { id: cam.id },
  data: action === "on" ? { aiEngine: "WATCHER", isOn: true } : { aiEngine: "FOLLOW", isOn: false },
});
console.log(
  action === "on"
    ? `${cam.name}: engine WATCHER, On — the watcher picks it up within 60 s.`
    : `${cam.name}: engine back to "follow master", Off — the watcher stops it within 60 s.`
);
