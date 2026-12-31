// Checks that the whole chat uses Luna, that it is asked a second time when it fails, and that no other AI takes over.
// No real AI is called: free.
// Run (laptop, app folder): npx tsx watcher/scripts/test-chat-ai.ts
import assert from "node:assert/strict";

Object.assign(process.env, { APP_URL: "http://test", WORKER_TOKEN: "test-token", AI_BACKEND: "gemini-api", GEMINI_API_KEY: "test", OPENAI_API_KEY: "sk-test", OPENAI_TIMEOUT_MS: "150", OPENAI_FILE_TIMEOUT_MS: "300", WORKER_PORT: "18787", CHAT_PROVIDER: "openai" });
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
const warnings: string[] = [];
console.warn = (m: string) => void warnings.push(m);
const logged: string[] = [];
console.log = (m: string) => void logged.push(m);
console.error = (m: string) => void warnings.push(m);

const server = startServer();
await new Promise((ok) => server.once("listening", ok));
const write = async (more: object) => {
  asked = [];
  const r = await fetch("http://127.0.0.1:18787/write", { method: "POST", headers: { Authorization: "Bearer test-token" }, body: JSON.stringify({ system: "s", prompt: "p", schema: { type: "object" }, ...more }) });
  const body = (await r.json()) as { answer?: { from: string }; model?: string };
  return { status: r.status, from: body.answer?.from, model: body.model, asked: asked.join(",") };
};
const viaLuna = { status: 200, from: "luna", model: "gpt-6-luna", asked: "luna" };
const second = { ...viaLuna, asked: "luna,luna" };
const failed = { status: 500, from: undefined, model: undefined, asked: "luna,luna" };
const gemini = { status: 200, from: "gemini", model: "gemini-3.5-flash", asked: "gemini-3.5-flash" };
const photo = [{ mime: "image/png", data: "aGk=" }];
const pdf = [{ mime: "application/pdf", data: "aGk=" }];

luna = good;
assert.deepEqual(await write({ chat: true }), viaLuna, "the chat uses Luna");
assert.equal(sent.input, "p");
assert.deepEqual(await write({ chat: true, system: "s".repeat(15_000) }), viaLuna, "long instructions are accepted");
assert.equal(sent.store, false, "nothing is stored there");
assert.deepEqual(await write({ chat: true, quick: true }), viaLuna, "notes of what the owner tells use Luna");
assert.ok(logged.at(-1)!.includes("chat helper"), "and are named in the log");
assert.deepEqual(await write({ chat: true, files: photo }), viaLuna, "photos use Luna");
assert.deepEqual(sent.input, [{ role: "user", content: [{ type: "input_image", image_url: "data:image/png;base64,aGk=", detail: "high" }, { type: "input_text", text: "p" }] }]);
assert.deepEqual(await write({ chat: true, files: pdf }), viaLuna, "PDFs use Luna");
assert.deepEqual(sent.input, [{ role: "user", content: [{ type: "input_file", filename: "document.pdf", file_data: "data:application/pdf;base64,aGk=" }, { type: "input_text", text: "p" }] }]);
assert.deepEqual(await write({}), gemini, "report words stay on Gemini");
assert.equal((await write({ quick: true })).asked, "gemini-3.1-flash-lite", "Moment Finder stays on Gemini");

const fails: [string, () => Response | Promise<Response>][] = [
  ["no credit", () => Response.json({ error: { code: "insufficient_quota", message: "for key sk-secret123" } }, { status: 429 })],
  ["wrong key", () => Response.json({ error: { message: "bad key" } }, { status: 401 })],
  ["service down", () => new Response("<html>", { status: 503 })],
  ["too slow", () => new Promise<Response>(() => {})],
  ["cut off", () => Response.json({ status: "incomplete", output: [{ content: [{ type: "output_text", text: '{"fr' }] }] })],
  ["refused", () => Response.json({ status: "completed", output: [{ content: [{ type: "refusal" }] }] })],
];
for (const [name, f] of fails)
  for (const more of [{}, { quick: true }, { files: photo }]) {
    let n = 0;
    luna = () => (n++ ? good() : f());
    assert.deepEqual(await write({ chat: true, ...more }), second, `${name}: the second try answers`);
    luna = f;
    assert.deepEqual(await write({ chat: true, ...more }), failed, `${name} twice: an error, and no other AI`);
  }
assert.ok(!warnings.join().includes("secret123"), "the key is never logged");
settings.chatProvider = "gemini";
assert.deepEqual(await write({ chat: true }), gemini, "switched to Gemini by hand");
assert.equal((await write({ chat: true, quick: true })).asked, "gemini-3.1-flash-lite");
assert.deepEqual(await write({ chat: true, files: photo }), gemini);
process.stdout.write("chat AI: all checks passed\n");
process.exit(0);
