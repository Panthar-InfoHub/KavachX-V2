// Checks which problem is shown in which situation (lib/problems.ts). No database.
// Run (laptop, app folder):  node --import tsx scripts/test-problems.mts
import assert from "node:assert/strict";
import { cameraProblem, codeFromAiText, PROBLEMS, problemLine } from "../lib/problems";

const now = Date.now();
const ago = (min: number) => new Date(now - min * 60_000);
const ok = { isOn: true, lastOnAt: ago(600), watcherLastSeenAt: ago(0.5), aiError: null };
const live = { checkedAt: ago(20), videoLive: true, note: null };
const dead = (c: keyof typeof PROBLEMS) => ({ checkedAt: ago(5), videoLive: false, note: problemLine(c) });
const see = (cam: object, last: Date | null, health: typeof live | ReturnType<typeof dead> | null = live) =>
  cameraProblem({ ...ok, ...cam }, last, health, now);

assert.equal(see({}, ago(1)), null, "all fine");
assert.equal(see({ aiError: "watcher:billing" }, ago(200)), "billing");
assert.equal(see({ isOn: false, aiError: "watcher:billing" }, ago(200)), null, "switched off: nothing to report");
assert.equal(see({ aiError: "some classic error" }, ago(1)), null, "classic text is not ours");
assert.equal(see({}, ago(200)), "no_description", "older watcher, no reason sent");
assert.equal(see({ watcherLastSeenAt: ago(9), aiError: "watcher:billing" }, ago(9)), "watcher_silent");
assert.equal(see({ lastOnAt: ago(1), watcherLastSeenAt: ago(90) }, ago(90)), null, "just switched on");
assert.equal(see({ lastOnAt: ago(5) }, ago(900)), null, "on for 5 min: still waiting for a description");
assert.equal(see({}, ago(30), dead("camera_offline")), "camera_offline");
assert.equal(see({}, ago(30), dead("video_server")), "video_server");
assert.equal(see({}, ago(1), dead("video_stopped")), null, "a newer description proves the video is back");
assert.equal(codeFromAiText("There are issues with your billing account"), "billing");
for (const p of Object.values(PROBLEMS))
  assert.ok(!/google|gemini|vertex|videodb/i.test(Object.values(p).join(" ")), `provider name in "${p.title}"`);
console.log("All checks passed.");
