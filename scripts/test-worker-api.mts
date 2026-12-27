// Checks the 4 worker routes (Phase 3 of docs/upgrade-plan.md) against a running app, then removes
// every test row it made. Uses ws reception (kavach-site2/ch8) with a temporary test rule.
// Run (terminal, app folder):
//   node --env-file=.env.local --import tsx scripts/test-worker-api.mts http://localhost:3000
//   node --env-file=.env.local --import tsx scripts/test-worker-api.mts https://kavach-x-v2.vercel.app
import { prisma } from "../lib/prisma";
import { istToday } from "../lib/worker";

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const token = process.env.WORKER_TOKEN;
if (!token) throw new Error("WORKER_TOKEN missing in .env.local");

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

async function call(method: "GET" | "POST", path: string, body?: unknown, auth: string | null = token!) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, json };
}

console.log(`Testing ${base}\n`);

// 1. No token / wrong token → 401
for (const [m, p] of [
  ["GET", "/api/worker/config"],
  ["POST", "/api/worker/descriptions"],
  ["POST", "/api/worker/alerts"],
  ["POST", "/api/worker/heartbeat"],
] as const) {
  const none = await call(m, p, m === "POST" ? {} : undefined, null);
  const wrong = await call(m, p, m === "POST" ? {} : undefined, "wrong-token");
  check(`${p} without token → 401`, none.status === 401 && wrong.status === 401, `${none.status}/${wrong.status}`);
}

// Test setup: ws reception set to the watcher engine + a temporary active rule (no VideoDB link,
// so the classic engine never attaches it). Everything is put back in "finally".
const cam = await prisma.camera.findUniqueOrThrow({ where: { mediamtxPath: "kavach-site2/ch8" } });
const before = { aiEngine: cam.aiEngine, watcherLastSeenAt: cam.watcherLastSeenAt, aiError: cam.aiError };
const today = istToday();
const usageBefore = await prisma.aiUsage.findUnique({ where: { cameraId_date: { cameraId: cam.id, date: today } } });
const rule = await prisma.rule.create({
  data: {
    cameraId: cam.id,
    textAsTyped: "TEST worker API rule (temporary)",
    strictText: "TEST worker API rule (temporary)",
    cooldownMinutes: 2,
  },
});
await prisma.camera.update({ where: { id: cam.id }, data: { aiEngine: "WATCHER" } });
const alertIds: string[] = [];
const keys = [`watcher/test/${Date.now()}-a.mp4`, `watcher/test/${Date.now()}-b.mp4`];

try {
  // 2. Config lists the camera with its rule
  const cfg = await call("GET", "/api/worker/config");
  const cameras = (cfg.json.cameras ?? []) as { id: string; rules: { id: string }[] }[];
  const mine = cameras.find((c) => c.id === cam.id);
  check("config → 200", cfg.status === 200, `master engine ${cfg.json.masterEngine}, ${cameras.length} watcher camera(s)`);
  check("config lists ws reception with the test rule", !!mine?.rules.some((r) => r.id === rule.id));

  // 3. Descriptions: one good row + one for an unknown camera; a bad body is refused
  const now = new Date().toISOString();
  const d = await call("POST", "/api/worker/descriptions", {
    descriptions: [
      { cameraId: cam.id, capturedAt: now, text: "TEST one staff member at the reception desk.", peopleCount: 1, objects: ["desk"], colours: ["blue"], model: "TEST", ruleHits: [{ ruleId: rule.id, reason: "test" }] },
      { cameraId: "no-such-camera", capturedAt: now, text: "TEST", model: "TEST" },
    ],
  });
  check("descriptions → saved 1, skipped 1", d.status === 200 && d.json.saved === 1 && d.json.skipped === 1, JSON.stringify(d.json));
  const bad = await call("POST", "/api/worker/descriptions", { descriptions: [{ cameraId: cam.id }] });
  check("descriptions with a bad body → 400", bad.status === 400, String(bad.status));
  const row = await prisma.description.findFirst({ where: { cameraId: cam.id, model: "TEST" } });
  check("description row is in Neon", !!row && row.peopleCount === 1, row?.text);

  // 4. Alerts: first → alert; same clip again → same alert; another clip inside the cool-down → ignored
  const start = new Date(Date.now() - 30_000).toISOString();
  const alert = { cameraId: cam.id, ruleId: rule.id, startTime: start, endTime: now, reason: "TEST worker API alert", r2Key: keys[0], bytes: 1234 };
  const a1 = await call("POST", "/api/worker/alerts", alert);
  if (typeof a1.json.alertId === "string") alertIds.push(a1.json.alertId);
  check("alert → created", a1.status === 200 && typeof a1.json.alertId === "string", JSON.stringify(a1.json));
  const a2 = await call("POST", "/api/worker/alerts", alert);
  check("same clip again → same alert (retry-safe)", a2.json.alertId === a1.json.alertId && a2.json.duplicate === true);
  const a3 = await call("POST", "/api/worker/alerts", { ...alert, r2Key: keys[1] });
  check("second hit inside cool-down → ignored", a3.json.ignored === "cool-down", JSON.stringify(a3.json));
  const a4 = await call("POST", "/api/worker/alerts", { ...alert, r2Key: "alerts/not-watcher.mp4" });
  check("clip outside watcher/ → 400", a4.status === 400, String(a4.status));
  const saved = alertIds[0]
    ? await prisma.alert.findUnique({ where: { id: alertIds[0] }, include: { storedClip: true } })
    : null;
  check(
    "alert row: source WATCHER, clip expires in ~30 days",
    saved?.source === "WATCHER" &&
      !!saved.storedClip?.expiresAt &&
      Math.abs(saved.storedClip.expiresAt.getTime() - Date.now() - 30 * 86_400_000) < 3_600_000
  );

  // 5. Heartbeat: camera marked seen, usage added to today's row
  const h = await call("POST", "/api/worker/heartbeat", {
    cameras: [{ cameraId: cam.id, framesSeen: 6, framesSkipped: 4, aiCalls: 2, inputTokens: 3000, outputTokens: 300, estCostUsd: 0.001 }],
  });
  check("heartbeat → 200", h.status === 200 && h.json.cameras === 1, JSON.stringify(h.json));
  const after = await prisma.camera.findUniqueOrThrow({ where: { id: cam.id } });
  check("camera watcherLastSeenAt updated", !!after.watcherLastSeenAt && Date.now() - after.watcherLastSeenAt.getTime() < 60_000);

  // 6. The reason the AI is not working: saved, kept by an older watcher's heartbeat, cleared when fine again
  const beat = async (problem?: string | null) => {
    const res = await call("POST", "/api/worker/heartbeat", { cameras: [{ cameraId: cam.id, problem }] });
    const row = await prisma.camera.findUniqueOrThrow({ where: { id: cam.id }, select: { aiError: true } });
    return res.status === 200 ? row.aiError : `HTTP ${res.status}`;
  };
  await prisma.camera.update({ where: { id: cam.id }, data: { aiError: null } });
  const steps = [await beat("billing"), await beat(undefined), await beat("something-new"), await beat(null)];
  check(
    "heartbeat problem saved, kept, unknown code ignored, cleared",
    JSON.stringify(steps) === JSON.stringify(["watcher:billing", "watcher:billing", "watcher:billing", null]),
    steps.join(" → ")
  );

  const usage = await prisma.aiUsage.findUnique({ where: { cameraId_date: { cameraId: cam.id, date: today } } });
  check("AiUsage counts added", (usage?.aiCalls ?? 0) - (usageBefore?.aiCalls ?? 0) === 2, `aiCalls ${usage?.aiCalls}`);
} finally {
  // Clean up: everything back as it was.
  await prisma.alert.deleteMany({ where: { id: { in: alertIds } } });
  await prisma.storedClip.deleteMany({ where: { key: { in: keys } } });
  await prisma.description.deleteMany({ where: { cameraId: cam.id, model: "TEST" } });
  await prisma.rule.delete({ where: { id: rule.id } });
  await prisma.camera.update({ where: { id: cam.id }, data: before });
  if (usageBefore) {
    const u = usageBefore;
    await prisma.aiUsage.update({
      where: { id: u.id },
      data: {
        framesSeen: u.framesSeen,
        framesSkipped: u.framesSkipped,
        aiCalls: u.aiCalls,
        inputTokens: u.inputTokens,
        outputTokens: u.outputTokens,
        estCostUsd: u.estCostUsd,
      },
    });
  } else {
    await prisma.aiUsage.deleteMany({ where: { cameraId: cam.id, date: today } });
  }
  console.log("\nTest rows removed, ws reception put back as it was.");
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed.");
process.exit(failures ? 1 : 0);
