// Calls the watcher's small web endpoint on the VM (Phase 7): turn text into meaning numbers,
// cut a search clip. Through the Cloudflare tunnel at VM_WORKER_URL (Access service token, same as
// the VM status page) + Bearer WORKER_TOKEN. Server-side only.
import { codeFromAiText, problemLine } from "@/lib/problems";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

async function call<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const res = await fetch(need("VM_WORKER_URL").replace(/\/$/, "") + path, {
    method: "POST",
    headers: {
      "CF-Access-Client-Id": need("CF_ACCESS_CLIENT_ID"),
      "CF-Access-Client-Secret": need("CF_ACCESS_CLIENT_SECRET"),
      Authorization: `Bearer ${need("WORKER_TOKEN")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  // The AI itself failed (billing, limits, login): say that in plain words, not the provider's raw text.
  const known = res.ok ? null : codeFromAiText(text);
  if (known) {
    console.error(`video server ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
    throw new Error(problemLine(known));
  }
  if (!res.ok) throw new Error(`video server ${path}: HTTP ${res.status} ${text.slice(0, 200)}`);
  return JSON.parse(text) as T;
}

/** Meaning numbers for up to 100 texts (same model and size as the descriptions). */
export async function embedOnVm(texts: string[]): Promise<number[][]> {
  const r = await call<{ embeddings: number[][] }>("/embed", { texts }, 30_000);
  return r.embeddings;
}

/** Cuts seconds of a camera's recording from start, stores it in R2 (watcher/search/…). */
export async function clipOnVm(path: string, start: Date, seconds: number): Promise<{ key: string; bytes: number }> {
  return call("/clip", { path, start: start.toISOString(), seconds }, 60_000);
}
