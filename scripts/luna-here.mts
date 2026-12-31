// Runs a chat test with THIS laptop's code of the VM part (watcher/src/server.ts) and the laptop's OPENAI_API_KEY,
// so the live VM is not touched. Only searches still go to the VM. Counts the money and stops at LUNA_LIMIT rupees (3).
// Free with made-up answers unless PAID=1. Use:
//   PAID=1 npx tsx --env-file=.env.local --import ./scripts/luna-here.mts scripts/test-chat-photos.mts
const paid = process.env.PAID === "1";
const limit = Number(process.env.LUNA_LIMIT) || 3;
const RUPEES = 92.4;
const vm = process.env.VM_WORKER_URL!.replace(/\/$/, "");
// Another LUNA_PORT for a second test at the same time.
const port = process.env.LUNA_PORT || "18788";
const here = `http://127.0.0.1:${port}`;
Object.assign(process.env, { APP_URL: "http://test", AI_BACKEND: "gemini-api", GEMINI_API_KEY: "not-used", CHAT_PROVIDER: "openai", WORKER_PORT: port });
if (!paid) process.env.OPENAI_API_KEY = "sk-made-up";

type Shape = { enum?: unknown[]; type?: string; properties?: Record<string, Shape> };
const fake = (s: Shape): unknown =>
  s.enum ? s.enum[0]
  : s.type === "object" ? Object.fromEntries(Object.entries(s.properties!).map(([k, v]) => [k, fake(v)]))
  : s.type === "array" ? [] : s.type === "boolean" ? false : s.type === "string" ? "made up" : 0;

const real = globalThis.fetch;
let [spent, reserved, calls, retries] = [0, 0, 0, 0];
globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === `${vm}/write`) return real(`${here}/write`, init);
  if (url.includes("googleapis.com")) throw new Error("the chat asked Gemini");
  if (!url.startsWith("https://api.openai.com/")) return real(input, init);
  calls++;
  const body = JSON.parse(String(init!.body));
  if (!paid) return Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: JSON.stringify(fake(body.text.format.schema)) }] }], usage: {} });
  // A guess on the high side: 0.6 rupees for a file, 0.15 for a text.
  const most = Array.isArray(body.input) ? 0.6 : 0.15;
  if (spent + reserved + most > limit) throw new Error("STOPPED: the money limit is reached");
  reserved += most;
  try {
    const res = await real(input, init);
    const text = await res.text();
    if (!res.ok) retries++;
    const u = JSON.parse(text).usage ?? {};
    const d = u.input_tokens_details ?? {};
    const [cached, wrote] = [d.cached_tokens ?? 0, d.cache_write_tokens ?? 0];
    spent += ((((u.input_tokens ?? 0) - cached - wrote) * 0.1 + cached * 0.01 + wrote * 0.125 + (u.output_tokens ?? 0) * 0.5) / 1e6) * RUPEES;
    return new Response(text, { status: res.status, headers: { "Content-Type": "application/json" } });
  } finally {
    reserved -= most;
  }
};
// The path in a variable: the app's type check does not cover the watcher.
const vmPart = "../watcher/src/server.ts";
const { startServer } = (await import(vmPart)) as { startServer: () => import("node:http").Server };
const server = startServer();
await new Promise((ok) => server.once("listening", ok));
process.on("exit", () => console.log(`\nLuna: ${calls} calls, ${retries} refused, ₹${spent.toFixed(2)}${paid ? "" : " (made-up answers, free)"}`));
export {};
