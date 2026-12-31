// Can the chat's AI read a printed bill as a photo, an iPhone photo (HEIC), a PDF and a Hindi note? And the three answers that
// were wrong on 31 Dec. Made-up bills; stores nothing. COSTS MONEY with PAID=1 (about ₹1-2), see luna-here.mts.
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { Document, Page, renderToBuffer, Text } from "@react-pdf/renderer";
import sharp from "sharp";
import { reply } from "../lib/chat/assistant";
import { readAttachment, readable } from "../lib/chat/files";
import type { Turn } from "../lib/chat/types";

let bad = 0;
const check = (name: string, ok: boolean) => (ok || bad++, console.log(`${ok ? "ok  " : "FAIL"} ${name}`));
const flat = (s: string) => s.replaceAll(",", "");
const BILL = ["Sneh Automobiles - Tax Invoice No. 4471", "Date: 29/12/2026", "Customer: Ramesh Patil", "TVS Jupiter 125 | 1 | 88,450", "Helmet | 2 | 2,360", "Insurance | 1 | 6,215", "Grand Total: Rs. 97,025"];
const HINDI = ["दिनांक 28/12/2026", "आज की बिक्री: 7 गाड़ी", "अपाचे 3, जुपिटर 4", "सर्विस: 23 गाड़ी", "नकद जमा: 1,45,600 रुपये"];
/** A slightly turned, soft photo of a paper. */
const photo = (lines: string[]) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1000"><rect width="1200" height="1000" fill="#f4efe2"/>${lines.map((l, i) => `<text x="90" y="${140 + i * 110}" font-size="44" font-family="FreeSans, Noto Serif Devanagari" fill="#223">${l}</text>`).join("")}</svg>`))
    .rotate(4, { background: "#777" }).blur(1.1).jpeg({ quality: 70 }).toBuffer();
const read = async (name: string, bytes: Uint8Array, want: string[]) => {
  const start = Date.now();
  const r = await readAttachment(name, bytes);
  console.log(`\n${name} (${((Date.now() - start) / 1000).toFixed(1)} s): ${r.about}\n${r.content}\n${r.facts.map((f) => `   fact: ${f.text}`).join("\n")}`);
  for (const w of want) check(`${name}: ${w}`, flat(r.content).toLowerCase().includes(w));
};
const pages = Array.from({ length: 3 }, (_, p) => h(Page, { key: p, size: "A4", style: { padding: 50 } }, [...(p === 1 ? BILL : [`Page ${p + 1}: stock list`, `Apache RTR 160: ${31 + p} pieces`]).map((l, i) => h(Text, { key: i, style: { marginBottom: 12 } }, l))]));
const bill = ["4471", "ramesh patil", "88450", "2360", "6215", "97025"];
const talk = async (qs: string[]) => {
  const turns: Turn[] = [];
  const out: string[] = [];
  for (const q of qs) {
    turns.push({ role: "user", text: q });
    const r = await reply(turns);
    turns.push({ role: "assistant", text: r.text });
    out.push(`\nQ: ${q}\nA: ${r.text}`);
  }
  console.log(out.join("\n"));
};
const heic = process.env.HEIC;
const jobs: [string, () => Promise<unknown>][] = [
  ["photo", async () => read("bill.jpg", await photo(BILL), bill)],
  ["Hindi photo", async () => read("note.jpg", await photo(HINDI), ["7", "3", "4", "23", "145600"])],
  ["PDF", async () => read("bill.pdf", new Uint8Array(await renderToBuffer(h(Document, {}, pages))), [...bill, "31", "33"])],
  ["iPhone photo", async () => {
    if (!heic) return console.log("no HEIC file given (HEIC=path)");
    const b = new Uint8Array(readFileSync(heic));
    const start = Date.now();
    const j = await readable("image/heic", b);
    const m = await sharp(j.bytes).metadata();
    console.log(`HEIC ${b.length} → ${m.format} ${m.width}x${m.height}, ${j.bytes.length} bytes, ${Date.now() - start} ms`);
    check("HEIC becomes a JPEG", m.format === "jpeg" && j.mime === "image/jpeg");
    await read("photo.heic", b, []);
  }],
  ["advice", () => talk(["How can I improve my business?", "Please tell me in Telugu"])],
  ["closing", () => talk(["kal dukan kab band hui"])],
];
await Promise.all(jobs.map(([name, f]) => f().catch((e: Error) => check(`${name}: ${e.message.slice(0, 200)}`, false))));
console.log(bad ? `\n${bad} check(s) failed` : "\nAll checks passed");
process.exit(bad ? 1 : 0);
