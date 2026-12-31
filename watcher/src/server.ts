// Small web endpoint for the app (Phase 7), on 127.0.0.1 only. The app reaches it through the
// Cloudflare tunnel (vm-worker.kavachx.io, Cloudflare Access service token) and must also send
// Authorization: Bearer <WORKER_TOKEN>.
//   POST /embed  { texts: string[] }                      → { embeddings: number[][] }
//   POST /clip   { path, start (ISO), seconds }           → { key, bytes }   (R2, watcher/search/…)
//   POST /write  { system, prompt, schema, quick?, chat?, files? } → { answer, model, tokens }   (report words;
//                quick = small helper steps; chat = the main steps of the business chat;
//                files = photos or PDFs the owner attached in the chat, base64)
//   GET  /health                                          → { ok: true }
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { settings } from "./settings.ts";
import { embedTexts } from "./ai/embed.ts";
import { writeChat, writeJson } from "./ai/write.ts";
import { cutAndStore, istParts } from "./clips.ts";
import { log } from "./log.ts";

const embedBody = z.object({ texts: z.array(z.string().min(1).max(2_000)).min(1).max(100) });
const writeBody = z.object({
  // The chat's instructions are about 10,000 letters.
  system: z.string().min(1).max(20_000),
  prompt: z.string().min(1).max(100_000),
  schema: z.record(z.string(), z.unknown()),
  quick: z.boolean().default(false),
  chat: z.boolean().default(false),
  files: z
    .array(z.object({ mime: z.enum(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]), data: z.base64() }))
    .max(1)
    .default([]),
});
const clipBody = z.object({
  path: z.string().regex(/^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/),
  start: z.iso.datetime({ offset: true }),
  seconds: z.number().int().min(5).max(600),
});

function authorized(req: IncomingMessage): boolean {
  const auth = req.headers.authorization ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const a = Buffer.from(token);
  const b = Buffer.from(settings.workerToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(req: IncomingMessage, maxBytes = 1_000_000): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > maxBytes) throw new Error("body too large");
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });
  if (!authorized(req)) return send(res, 401, { error: "unauthorized" });

  if (req.method === "POST" && url.pathname === "/embed") {
    const body = embedBody.safeParse(await readJson(req));
    if (!body.success) return send(res, 400, { error: "invalid body" });
    return send(res, 200, { embeddings: await embedTexts(body.data.texts) });
  }

  if (req.method === "POST" && url.pathname === "/write") {
    const body = writeBody.safeParse(await readJson(req, 7_000_000));
    if (!body.success) return send(res, 400, { error: "invalid body" });
    const { system, prompt, schema, quick, chat, files } = body.data;
    const r = chat && !files.length ? await writeChat(system, prompt, schema) : await writeJson(system, prompt, schema, quick, files);
    log.info("server", `${files.length ? "attached file" : chat ? "chat" : quick ? "chat helper" : "report words"} · ${r.model} · ${r.ms} ms, ${r.inputTokens}/${r.outputTokens} tokens`);
    return send(res, 200, r);
  }

  if (req.method === "POST" && url.pathname === "/clip") {
    const body = clipBody.safeParse(await readJson(req));
    if (!body.success) return send(res, 400, { error: "invalid body" });
    const { path, seconds } = body.data;
    const start = new Date(body.data.start);
    const { day, time } = istParts(start);
    const key = `watcher/search/${path}/${day}/${time}-${seconds}s.mp4`;
    const saved = await cutAndStore(path, start, seconds, key);
    log.info("server", `search clip ${key} (${(saved.bytes / 1e6).toFixed(1)} MB)`);
    return send(res, 200, saved);
  }

  return send(res, 404, { error: "not found" });
}

export function startServer() {
  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      log.error("server", `${req.method} ${req.url}: ${(e as Error).message.slice(0, 300)}`);
      if (!res.headersSent) send(res, 500, { error: (e as Error).message.slice(0, 300) });
    });
  });
  server.listen(settings.workerPort, "127.0.0.1", () =>
    log.info("server", `listening on 127.0.0.1:${settings.workerPort}`)
  );
  return server;
}
