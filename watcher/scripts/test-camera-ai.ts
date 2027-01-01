// Which AI reads a camera's pictures, and what happens when OpenAI fails. No real AI is called: free.
// Run (laptop, app folder): npx tsx watcher/scripts/test-camera-ai.ts
import assert from "node:assert/strict";

const A = "site/ch8", B = "site/ch3";
Object.assign(process.env, {
  APP_URL: "http://test", WORKER_TOKEN: "t", OPENAI_API_KEY: "sk-chat", OPENAI_CAMERA_KEY: "sk-camera", OPENAI_CAMERAS: A,
  OPENAI_CAMERAS_FROM: "2027-01-02T00:00:00+05:30", OPENAI_CAMERAS_UNTIL: "2027-01-03T00:00:00+05:30", OPENAI_CAMERA_TIMEOUT_MS: "100",
});
const { aiFor } = await import("../src/ai/openai-camera.ts");

const scene = { description: "One person.", people_count: 1, notable_objects: [], colours: [], is_night: false, rule_hits: [] };
let now = Date.parse("2027-01-02T12:00:00+05:30");
Date.now = () => now;
const warnings: string[] = [];
console.warn = (m: string) => void warnings.push(m);
setInterval(() => {}, 1000); // the waiting below does not keep the test alive by itself
let calls = 0;
let headers: Record<string, string> = {};
const usage = { input_tokens: 1100, output_tokens: 300, input_tokens_details: { cached_tokens: 100, cache_write_tokens: 1000 } };
const good = () => Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: JSON.stringify(scene) }] }], usage });
let luna: () => Response | Promise<Response> = good;
globalThis.fetch = async (_url, init) => {
  calls++;
  headers = init!.headers as Record<string, string>;
  return Promise.race([Promise.resolve(luna()), new Promise<never>((_, no) => init!.signal!.addEventListener("abort", () => no(init!.signal!.reason)))]);
};
const gemini = { model: "gemini", describe: async () => ({ scene, model: "gemini", inputTokens: 1, outputTokens: 1, costUsd: 1, ms: 1 }) };
const input = { jpeg: Buffer.from("x"), instructions: "i", rules: [] };
const LUNA_COST = (1000 * 0.125 + 100 * 0.01 + 300 * 0.5) / 1e6;

const r = await aiFor(A, gemini).describe(input);
assert.equal(r.model, "gpt-6-luna");
assert.ok(Math.abs(r.costUsd - LUNA_COST) < 1e-12, "cost with first-time and repeated text");
assert.equal(headers.Authorization, "Bearer sk-camera", "the camera's own key, not the chat's");
calls = 0;
assert.equal((await aiFor(B, gemini).describe(input)).model, "gemini", "other cameras stay");
for (const [t, model] of [["2027-01-01T23:59:59+05:30", "gemini"], ["2027-01-02T00:00:00+05:30", "gpt-6-luna"], ["2027-01-02T23:59:59+05:30", "gpt-6-luna"], ["2027-01-03T00:00:00+05:30", "gemini"]]) {
  now = Date.parse(t);
  assert.equal((await aiFor(A, gemini).describe(input)).model, model, t);
}
assert.equal(calls, 2, "nothing is sent outside the trial day");
now = Date.parse("2027-01-02T12:00:00+05:30");

const fails: [string, boolean, () => Response | Promise<Response>][] = [
  ["limit reached", true, () => Response.json({ error: { code: "project_spend_limit_exceeded", message: "key sk-secret123" } }, { status: 429 })],
  ["wrong key", true, () => Response.json({ error: {} }, { status: 401 })],
  ["service down", false, () => new Response("<html>", { status: 503 })],
  ["too slow", false, () => new Promise<Response>(() => {})],
  ["bad answer", false, () => Response.json({ status: "incomplete", output: [], usage })],
];
for (const [name, rests, f] of fails) {
  const ai = aiFor(A, gemini);
  luna = f;
  const x = await ai.describe(input);
  assert.equal(x.model, "gemini", `${name}: Gemini reads the picture`);
  if (name === "bad answer") assert.ok(Math.abs(x.costUsd - 1 - LUNA_COST) < 1e-9, "a paid but useless answer is counted");
  luna = good;
  assert.equal((await ai.describe(input)).model, rests ? "gemini" : "gpt-6-luna", `${name}: the next picture`);
  now += 5 * 60_000;
  assert.equal((await ai.describe(input)).model, "gpt-6-luna", `${name}: back after the rest`);
}
assert.ok(warnings.length >= 5 && !warnings.join().includes("secret123"), "failures are logged, the key never");
process.stdout.write("camera AI: all checks passed\n");
process.exit(0);
