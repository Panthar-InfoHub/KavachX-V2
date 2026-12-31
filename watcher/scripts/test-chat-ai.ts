// Checks which AI answers the chat, and that Gemini takes over. No real AI is called: free.
// Run (laptop, app folder): npx tsx watcher/scripts/test-chat-ai.ts
import assert from "node:assert/strict";

Object.assign(process.env, { APP_URL: "http://test", WORKER_TOKEN: "test-token", AI_BACKEND: "gemini-api", GEMINI_API_KEY: "test", OPENAI_API_KEY: "sk-test", OPENAI_TIMEOUT_MS: "150", WORKER_PORT: "18787", CHAT_PROVIDER: "openai" });
const { settings } = await import("../src/settings.ts");
const { startServer } = await import("../src/server.ts");

const real = globalThis.fetch;
let asked: string[] = [];
let sent: Record<string, unknown> = {};
let luna: () => Response | Promise<Response> = () => Response.json({});
const good = () => Response.json({ status: "completed", output: [{ content: [] }, { content: [{ type: "output_text", text: '{"from":"luna"}' }] }], usage: { input_tokens: 10, output_tokens: 5 } });
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://127.0.0.1:18787")) return real(input, init);
  if (url.startsWith("https://api.openai.com/")) {
    asked.push("luna");
    sent = JSON.parse(String(init!.body));
    return Promise.race([Promise.resolve(luna()), new Promise<never>((_, no) => init!.signal!.addEventListener("abort", () => no(init!.signal!.reason)))]);
  }
  asked.push(url.match(/models\/([^:]+)/)?.[1] ?? url);
  return Response.json({ candidates: [{ content: { parts: [{ text: '{"from":"gemini"}' }] }, finishReason: "STOP" }], usageMetadata: {} });
};
// The minute of rest is skipped by moving the clock.
const now = Date.now;
let ahead = 0;
Date.now = () => now() + ahead;
const warnings: string[] = [];
console.warn = (m: string) => void warnings.push(m);
console.log = () => {};

const server = startServer();
await new Promise((ok) => server.once("listening", ok));
const write = async (more: object) => {
  asked = [];
  const r = await fetch("http://127.0.0.1:18787/write", { method: "POST", headers: { Authorization: "Bearer test-token" }, body: JSON.stringify({ system: "s", prompt: "p", schema: { type: "object" }, ...more }) });
  const body = (await r.json()) as { answer?: { from: string }; model?: string };
  return { from: body.answer?.from, model: body.model, asked: asked.join(",") };
};
const viaLuna = { from: "luna", model: "gpt-6-luna", asked: "luna" };
const backup = { from: "gemini", model: "gemini-3.5-flash", asked: "luna,gemini-3.5-flash" };
const direct = { ...backup, asked: "gemini-3.5-flash" };

luna = good;
assert.deepEqual(await write({ chat: true }), viaLuna, "the chat uses Luna");
assert.deepEqual(await write({ chat: true, system: "s".repeat(15_000) }), viaLuna, "long instructions are accepted");
assert.equal(sent.store, false, "nothing is stored there");
assert.deepEqual(await write({}), direct, "report words stay on Gemini");
assert.equal((await write({ quick: true })).asked, "gemini-3.1-flash-lite", "helper steps stay on the small Gemini");
assert.deepEqual(await write({ chat: true, files: [{ mime: "image/png", data: "aGk=" }] }), direct, "photos stay on Gemini");

const fails: [string, () => Response | Promise<Response>][] = [
  ["no credit", () => Response.json({ error: { code: "insufficient_quota", message: "for key sk-secret123" } }, { status: 429 })],
  ["wrong key", () => Response.json({ error: { message: "bad key" } }, { status: 401 })],
  ["service down", () => new Response("<html>", { status: 503 })],
  ["too slow", () => new Promise<Response>(() => {})],
];
for (const [name, f] of fails) {
  luna = f;
  assert.deepEqual(await write({ chat: true }), backup, `${name}: Gemini answers`);
  luna = good;
  assert.deepEqual(await write({ chat: true }), direct, `${name}: Luna rests for a minute`);
  ahead += 61_000;
  assert.deepEqual(await write({ chat: true }), viaLuna, `${name}: Luna is used again after a minute`);
}
for (const [name, body] of [["cut off", { status: "incomplete", output: [{ content: [{ type: "output_text", text: '{"fr' }] }] }], ["refused", { status: "completed", output: [{ content: [{ type: "refusal" }] }] }]] as const) {
  luna = () => Response.json(body);
  assert.deepEqual(await write({ chat: true }), backup, `${name}: Gemini answers`);
  luna = good;
  assert.deepEqual(await write({ chat: true }), viaLuna, `${name}: only that one answer`);
}
assert.ok(warnings.length === 6 && !warnings.join().includes("secret123"), "each failure is logged, never the key");
settings.chatProvider = "gemini";
assert.deepEqual(await write({ chat: true }), direct, "switched to Gemini");
settings.chatProvider = "openai";
settings.openAiKey = "";
assert.deepEqual(await write({ chat: true }), direct, "no key: Gemini");
process.stdout.write("chat AI: all checks passed\n");
process.exit(0);
