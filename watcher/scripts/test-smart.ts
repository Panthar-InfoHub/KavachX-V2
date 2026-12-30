// Checks the smart guard and the alerts' second look. No AI, no video, no app.
// Run (laptop, app folder): npx tsx watcher/scripts/test-smart.ts
import assert from "node:assert/strict";

for (const k of ["APP_URL", "WORKER_TOKEN"]) process.env[k] ??= "http://test";
const { whySend, withChoice } = await import("../src/smart.ts");
const { bikeContact } = await import("../src/bike.ts");
const { AlertTracker } = await import("../src/alerts.ts");

const limits = { minShare: 0.005, forceS: 600, frameS: 10 };
const on = { on: true, bigGapS: 20, smallGapS: 60, bigShare: 0.1 };
const off = { ...on, on: false };

/** Seconds at which a picture is sent, with one picture every 10 s and the same change in each. */
function sent(share: number, t: typeof on, seconds: number, jitter = 0) {
  const out: number[] = [];
  let last = 0;
  for (let s = 10; s <= seconds; s += 10) {
    const now = s + (s % 20 ? jitter : -jitter);
    if (whySend({ share, sinceS: now - last, secondLook: false }, t, limits)) out.push((last = now));
  }
  return out;
}

assert.equal(sent(0.2, on, 600).length, 30, "big change: every 20 s");
assert.equal(sent(0.03, on, 600).length, 10, "small change: every 60 s");
assert.equal(sent(0.001, on, 1200).length, 2, "nothing: every 10 minutes");
assert.equal(sent(0.03, off, 600).length, 60, "off: every changed picture");
assert.equal(sent(0.001, off, 1200).length, 2, "off: nothing: every 10 minutes");
assert.equal(sent(0.2, on, 600, 1.5).length, 30, "big change, pictures a little early or late");
assert.equal(sent(0.03, on, 600, 1.5).length, 10, "small change, pictures a little early or late");
assert.ok(whySend({ share: 0.1, sinceS: 20, secondLook: false }, on, limits), "10% is big");
assert.equal(whySend({ share: 0.099, sinceS: 20, secondLook: false }, on, limits), null, "just under is small");
assert.ok(whySend({ share: 0, sinceS: 10, secondLook: true }, on, limits), "second look: at once, even when nothing moved");
assert.equal(whySend({ share: 0, sinceS: 10, secondLook: true }, off, limits), null, "off: no second look");

// The app's choice (Control Room).
assert.deepEqual(withChoice(on, { on: true, big: 30, small: 120 }), { ...on, bigGapS: 30, smallGapS: 120 }, "the app's timings");
assert.equal(withChoice(on, { on: false, big: 20, small: 60 }).on, false, "switched off in the app");
assert.deepEqual(withChoice(on, undefined), on, "an older app: nothing changes");
assert.deepEqual(withChoice(on, { on: true, big: 0, small: 60 }), on, "a wrong value is ignored");

// Alerts: one hit asks for a second look; after the second hit the alert is raised and the cool-down is quiet.
const rule = { id: "r1", text: "someone at the desk", strictText: "", cooldownMinutes: 5 };
const tracker = new AlertTracker("c1", "test", "x/y");
let raised = 0;
(tracker as unknown as { raise: () => Promise<void> }).raise = async () => void raised++;
const t0 = Date.now();
const at = (s: number) => new Date(t0 + s * 1000);
const hit = [{ ruleId: "r1", reason: "seen" }];
assert.equal(tracker.waiting([rule], at(0)), false, "nothing hit yet");
tracker.onResult([rule], hit, at(0));
assert.equal(tracker.waiting([rule], at(10)), true, "one hit waits");
assert.equal(tracker.waiting([rule], at(90)), false, "not for ever");
assert.equal(tracker.waiting([], at(10)), false, "a rule that was removed does not count");
tracker.onResult([rule], [], at(10));
assert.equal(tracker.waiting([rule], at(20)), false, "the second look said no");
tracker.onResult([rule], hit, at(30));
tracker.onResult([rule], hit, at(40));
assert.equal(raised, 1, "two hits in a row: alert");
tracker.onResult([rule], hit, at(60));
assert.equal(tracker.waiting([rule], at(70)), false, "no extra pictures during the cool-down");
// Every pair the page allows has a price, and slower never costs more.
const o = await import(new URL("../../lib/smart-options.ts", import.meta.url).href);
for (const big of o.BIG_CHOICES) for (const small of o.SMALL_CHOICES) {
  const s = { on: true, big, small };
  assert.equal(o.isSmartWatching(s), big <= small, `allowed: ${big}/${small}`);
  if (big <= small) assert.ok(o.monthlyRupees(s) > 0 && o.monthlyRupees(s) < o.monthlyRupees({ ...s, on: false }), `price: ${big}/${small}`);
}
for (const bad of [null, {}, { on: true, big: 1, small: 60 }, { on: "yes", big: 20, small: 60 }]) assert.equal(o.isSmartWatching(bad), false);

// The bike test must be the same as the app's.
const app = (await import(new URL("../../lib/report/figures.ts", import.meta.url).href)) as { bikeInterestIn: (t: string) => boolean };
for (const [text, want] of [
  ["One customer is sitting on a motorcycle near the sales desk.", true],
  ["A man is leaning over a scooter. Two people talk.", true],
  ["No one is currently touching or sitting on the display motorcycles.", false],
  ["People are sitting on chairs. Motorcycles are parked.", false],
  ["A woman is walking through the aisle holding a phone, while several motorcycles are displayed.", false],
] as const) {
  assert.equal(bikeContact(text), want, text);
  assert.equal(app.bikeInterestIn(text), want, `app: ${text}`);
}
console.log("smart guard: all checks passed");
