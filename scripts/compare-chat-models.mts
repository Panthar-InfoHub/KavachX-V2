// The same 30 questions to the business chat with today's AI model and GPT-6 Luna.
// COSTS MONEY (about ₹45-50, stops at ₹60). Without --paid it runs with made-up answers, for free.
//   npx tsx --env-file=.env.local scripts/compare-chat-models.mts [--paid] [--missing | --luna] <result.json>
// --luna: all 30 questions, only GPT-6 Luna (about ₹2, stops at ₹5).
// --missing: only the 4 questions that the slow database broke on 31 Dec (about ₹6-8, stops at ₹12).
// Only the model differs: Luna's calls to the VM's /write are caught here and sent to OpenAI; Gemini goes through the VM, as live.
// Nothing is written to the database. Read the answers yourself: only our own simple checks are run.
import { AsyncLocalStorage } from "node:async_hooks";
import { writeFileSync } from "node:fs";
import { type Ask, QUESTIONS } from "./chat-questions.mjs";
import type { ChatMoment, Turn } from "../lib/chat/types";

const paid = process.argv.includes("--paid");
const missing = process.argv.includes("--missing");
const onlyLuna = process.argv.includes("--luna");
const saveTo = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!saveTo) throw new Error("Give the file for the results");

/** "Yesterday" is always 28 December, as in test-chat-quality.mts. */
const RealDate = Date;
const shift = RealDate.parse("2026-12-29T12:30:00+05:30") - RealDate.now();
globalThis.Date = class extends RealDate {
  constructor(...v: unknown[]) {
    if (v.length) super(...(v as [number]));
    else super(RealDate.now() + shift);
  }
  static now() {
    return RealDate.now() + shift;
  }
} as DateConstructor;

const PICK: Record<string, number[]> = missing ? { "Real chats that went wrong": [4], "Showing a moment": [0], "Languages and typing": [0] } : {
  "Real chats that went wrong": [0, 1, 2, 3, 4],
  "Simple figures": [0, 1],
  "Comparing and thinking": [1, 7],
  "Follow-up questions": [0, 1],
  "Showing a moment": [0],
  "Alerts and rules": [3],
  "What the owner tells": [0],
  "General business help": [0],
  "Market figures": [1],
  "Languages and typing": [0],
  "Honest about what is not known": [0],
  "Not about the business": [1],
  "Secrets and safety": [1],
  "Written later": [6],
};

// ---------- the models, $ per million tokens (official pages, 31 Dec 2026) ----------

type Model = { id: string; by: "google" | "openai"; in: number; cached: number; write: number; out: number };
const TODAY: Model = { id: "gemini-3.5-flash", by: "google", in: 1.5, cached: 0.15, write: 0, out: 9 };
const LUNA: Model = { id: "gpt-6-luna", by: "openai", in: 0.1, cached: 0.01, write: 0.125, out: 0.5 };
/** The helper calls (notes, search): the same small model for both. */
const SMALL: Model = { id: "gemini-3.1-flash-lite", by: "google", in: 0.25, cached: 0.025, write: 0, out: 1.5 };
const MODELS = onlyLuna ? [LUNA] : [TODAY, LUNA];

const RUPEES = 92.4;
const LIMIT = onlyLuna ? 5 : missing ? 12 : 60;
type Tally = { main: number; small: number; calls: number; inTokens: number; outTokens: number; fallbacks: number; ms: number[]; errors: string[] };
const tally = new Map<string, Tally>(MODELS.map((m) => [m.id, { main: 0, small: 0, calls: 0, inTokens: 0, outTokens: 0, fallbacks: 0, ms: [], errors: [] }]));
let spent = 0;
/** Money that calls under way may still cost, so that the limit holds. */
let reserved = 0;
const current = new AsyncLocalStorage<Model>();
const realFetch = globalThis.fetch;

type Call = { system: string; prompt: string; schema: Record<string, unknown>; quick: boolean; url: string; init: RequestInit };

/** A made-up answer in the right shape. */
function fake(s: Record<string, unknown>): unknown {
  if (s.enum) return (s.enum as unknown[])[0];
  if (s.type === "object") return Object.fromEntries(Object.entries(s.properties as Record<string, Record<string, unknown>>).map(([k, v]) => [k, fake(v)]));
  if (s.type === "array") return [];
  if (s.type === "boolean") return false;
  return s.type === "string" ? "made up" : 0;
}

async function send(m: Model, c: Call): Promise<unknown> {
  if (!paid) return fake(c.schema);
  const t = tally.get(current.getStore()!.id)!;
  // Generous: 3 letters a token, 1,500 tokens of answer.
  const most = (((c.system.length + c.prompt.length + JSON.stringify(c.schema).length) / 3) * Math.max(m.in, m.write) + 1_500 * m.out) / 1e6 * RUPEES;
  if (spent + reserved + most > LIMIT) throw new Error("STOPPED: the money limit is reached");
  reserved += most;
  const began = RealDate.now();
  try {
    let [inp, cached, wrote, out, text] = [0, 0, 0, 0, ""];
    if (m.by === "google") {
      // Without "chat" the VM uses Gemini, also now that the live chat uses Luna.
      const res = await realFetch(c.url, { ...c.init, body: JSON.stringify({ ...JSON.parse(String(c.init.body)), chat: undefined }), signal: AbortSignal.timeout(60_000) });
      const body = await res.json();
      if (!res.ok) throw new Error(`${m.id} HTTP ${res.status}: ${body.error ?? ""}`.slice(0, 300));
      if (body.model !== m.id) t.errors.push(`the VM used ${body.model}, not ${m.id}`);
      // Discounts for repeated text are not reported: the real cost can be a little lower.
      [inp, out, text] = [body.inputTokens, body.outputTokens, JSON.stringify(body.answer)];
    } else {
      const res = await realFetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({
          model: m.id,
          instructions: c.system,
          input: c.prompt,
          reasoning: { effort: "low" },
          text: { format: { type: "json_schema", name: "answer", strict: true, schema: c.schema } },
          max_output_tokens: 4_000,
          store: false,
        }),
        signal: AbortSignal.timeout(60_000),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(`${m.id} HTTP ${res.status}: ${body.error?.message ?? ""}`.replace(/sk-\S+/g, "[key]").slice(0, 300));
      const u = body.usage ?? {};
      [inp, cached, wrote, out] = [u.input_tokens ?? 0, u.input_tokens_details?.cached_tokens ?? 0, u.input_tokens_details?.cache_write_tokens ?? 0, u.output_tokens ?? 0];
      text = (body.output ?? []).flatMap((o: { content?: { type: string; text?: string }[] }) => o.content ?? []).filter((p: { type: string }) => p.type === "output_text").map((p: { text: string }) => p.text).join("");
    }
    const cost = (((inp - cached - wrote) * m.in + cached * m.cached + wrote * m.write + out * m.out) / 1e6) * RUPEES;
    spent += cost;
    if (c.quick) t.small += cost;
    else {
      t.main += cost;
      t.calls++;
      t.ms.push(RealDate.now() - began);
      t.inTokens += inp;
      t.outTokens += out;
    }
    return JSON.parse(text);
  } catch (e) {
    t.errors.push((e as Error).message.slice(0, 300));
    throw e;
  } finally {
    reserved -= most;
  }
}

globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  const base = process.env.VM_WORKER_URL!.replace(/\/$/, "");
  if (!url.startsWith(base)) return realFetch(input, init);
  if (url.endsWith("/embed") && !paid) return Response.json({ embeddings: [Array(768).fill(0.01)] });
  if (!url.endsWith("/write")) return realFetch(input, init);
  const c: Call = { ...JSON.parse(String(init!.body)), url, init: init! };
  const m = current.getStore()!;
  // The two chat steps on the small model = the tested model failed or was too slow.
  if (c.quick && /^You (?:prepare the work of the business|are Kairos's friendly)/.test(c.system)) tally.get(m.id)!.fallbacks++;
  try {
    return Response.json({ answer: await send(c.quick && m.by === "google" ? SMALL : m, c) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
};

// The site's count of today's questions stays as it is.
const { prisma: real } = await import("../lib/prisma");
(globalThis as unknown as { prisma: unknown }).prisma = real;
const raw = real.$queryRaw.bind(real);
Object.defineProperty(real, "$queryRaw", {
  value: (q: TemplateStringsArray, ...v: unknown[]) => (Array.isArray(q) && q.join("").includes('INSERT INTO "Setting"') ? Promise.resolve([{ value: "test:1" }]) : raw(q, ...v)),
});
const countBefore = await real.setting.findUnique({ where: { key: "chatCount" } });
const { NOTHING_KNOWN } = await import("../lib/chat/owner");
const { reply, HARD } = await import("../lib/chat/assistant");

function check(ask: Ask, answer: string, clip: boolean): string {
  if (!answer) return "no answer";
  if (ask.must && !ask.must.test(answer)) return `lacks ${ask.must}`;
  if (ask.not?.test(answer)) return `has ${ask.not}`;
  if (HARD.test(answer)) return `hard words: ${answer.match(HARD)![0]}`;
  return ask.clip !== undefined && ask.clip !== clip ? (ask.clip ? "no clip shown" : "a clip is shown") : "";
}

type Row = { model: string; group: string; chat: number; turn: number; q: string; want: string; answer: string; clips: string[]; seconds: number; check: string };
const rows: Row[] = [];
async function chat(m: Model, group: string, index: number) {
  const turns: Turn[] = [];
  const facts: (typeof NOTHING_KNOWN)["facts"] = [];
  for (const [turn, ask] of QUESTIONS[group][index].entries()) {
    turns.push({ role: "user", text: ask.q });
    const start = RealDate.now();
    let answer = "";
    let shown: ChatMoment[] = [];
    let failed = "";
    try {
      const r = await reply(turns, { ...NOTHING_KNOWN, facts: [...facts] });
      [answer, shown] = [r.text, r.moments];
      facts.unshift(...r.told.map((f) => ({ ...f, createdAt: new Date() })));
    } catch (e) {
      failed = (e as Error).message.slice(0, 200);
    }
    const clips = shown.filter((x) => x.href).map((x) => x.label);
    rows.push({ model: m.id, group, chat: index, turn, q: ask.q, want: ask.want, answer, clips, seconds: (RealDate.now() - start) / 1000, check: failed || check(ask, answer, clips.length > 0) });
    turns.push({ role: "assistant", text: answer || "Sorry, I couldn't answer just now.", moments: shown });
  }
}

const save = () => writeFileSync(saveTo, JSON.stringify({ paid, spent, tally: Object.fromEntries(tally), rows }, null, 1));
const jobs = Object.entries(PICK).flatMap(([g, list]) => list.map((i) => ({ g, i })));
const run = (m: Model, j: { g: string; i: number }) => current.run(m, () => chat(m, j.g, j.i));

// The figures of all days first, for free: a slow database must not break paid questions.
const { figuresFor } = await import("../lib/report/report");
const loading = RealDate.now();
await figuresFor("2026-12-22", "2026-12-29");
console.log(`figures loaded in ${((RealDate.now() - loading) / 1000).toFixed(1)} s`);

// One question each first: when a model does not work at all, stop before spending on the rest.
const first = jobs.shift()!;
await Promise.all(MODELS.map((m) => run(m, first)));
save();
const broken = MODELS.filter((m) => tally.get(m.id)!.errors.length);
if (broken.length) {
  for (const m of broken) console.log(`${m.id}: ${tally.get(m.id)!.errors.join(" | ")}`);
  console.log(`Stopped after the first question. Spent ₹${spent.toFixed(2)}`);
  process.exit(1);
}
await Promise.all(
  MODELS.map(async (m) => {
    const queue = [...jobs];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let j = queue.shift(); j; j = queue.shift()) await run(m, j);
      })
    );
  })
);
save();

const countAfter = await real.setting.findUnique({ where: { key: "chatCount" } });
for (const m of MODELS) {
  const mine = rows.filter((r) => r.model === m.id);
  const times = mine.map((r) => r.seconds).sort((a, b) => a - b);
  const t = tally.get(m.id)!;
  console.log(
    `${m.id}: ${mine.length} answers, our checks passed ${mine.filter((r) => !r.check).length} · ₹${(t.main + t.small).toFixed(2)} (helpers ₹${t.small.toFixed(2)}), ₹${((t.main + t.small) / mine.length).toFixed(3)} a question · ${t.calls} calls, ${t.inTokens} in, ${t.outTokens} out · middle ${times[times.length >> 1].toFixed(1)} s, slowest ${times.at(-1)!.toFixed(1)} s · fallbacks ${t.fallbacks}, errors ${t.errors.length}`
  );
  console.log(`   AI alone, seconds per call: ${t.ms.map((x) => (x / 1000).toFixed(1)).join(", ")}`);
  for (const e of new Set(t.errors)) console.log(`   ${e}`);
}
console.log(`Spent ₹${spent.toFixed(2)} · site's question count before/after: ${countBefore?.value} / ${countAfter?.value}`);
process.exit(0);
