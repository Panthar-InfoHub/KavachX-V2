// Test of files and facts from the owner in the business chat:
//   npx tsx --env-file=.env.local scripts/test-chat-files.mts                          (reading and answers; stores nothing)
//   npx tsx --env-file=.env.local scripts/test-chat-files.mts http://localhost:3000    (also the routes; deletes what it made)
import * as XLSX from "xlsx";
import { LEAK, reply } from "../lib/chat/assistant";
import type { Reply } from "../lib/chat/chat";
import { FileProblem, kindOf, readAttachment } from "../lib/chat/files";
import { cleanFacts, type Fact, type Owner, totals } from "../lib/chat/owner";
import { readSheet, toNumber } from "../lib/chat/sheet";
import type { AskReply, Attached, Message, SavedInfo, Turn } from "../lib/chat/types";

let failed = 0;
function check(name: string, ok: boolean, more?: unknown) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || more === undefined ? "" : `\n     got: ${typeof more === "string" ? more : JSON.stringify(more)}`}`);
}
const bytes = (s: string) => new TextEncoder().encode(s);

// ---------- our own reading and adding up ----------

check("Indian numbers", toNumber("1,20,000") === 120000 && toNumber("₹ 450.50") === 450.5 && toNumber("Rs. 300/-") === 300);
check("not numbers", [toNumber("12-13"), toNumber("KA 01"), toNumber(""), toNumber("5/12/2026")].every((x) => x === null));

const csv = `Sneh Automobiles,,,,
Date,Model,Salesperson,Mobile,Amount
05/12/2026,Apache,Ravi,9876543210,"1,20,000"
05/12/2026,Jupiter,Ravi,9876543211,"85,000"
06/12/2026,Apache,Sita,9876543212,"1,20,000"
13/12/2026,Ntorq,Sita,9876543213,"95,500"
Total,,,,"4,20,500"
`;
const fromCsv = readSheet(bytes(csv), true);
check("total without the Total row", fromCsv.includes('Total of "Amount": 420500'), fromCsv);
check("dates are day first", fromCsv.includes("2026-12-05: 2 rows, Amount 205000") && fromCsv.includes("2026-12-13"), fromCsv);
check("per model", fromCsv.includes("Apache: 2 rows, Amount 240000"), fromCsv);
check("phone numbers are not added up", !fromCsv.includes('Total of "Mobile"') && fromCsv.includes("9876543210"), fromCsv);

const sheet = XLSX.utils.aoa_to_sheet([["Day", "Bikes sold"], [new Date(Date.UTC(2026, 11, 25)), 7], [new Date(Date.UTC(2026, 11, 26)), 9]], { UTC: true });
const book = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(book, sheet, "December");
const xlsx = new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
const fromXlsx = readSheet(xlsx, false);
check("Excel dates and total", fromXlsx.includes("2026-12-25 | 7") && fromXlsx.includes('Total of "Bikes sold": 16'), fromXlsx);
const xls = new Uint8Array(XLSX.write(book, { type: "array", bookType: "biff8" }) as ArrayBuffer);
check("old .xls", kindOf("a.xls", xls).read === "sheet" && readSheet(xls, false).includes("16"));

const refused = (name: string, b: Uint8Array) => {
  try {
    kindOf(name, b);
    return false;
  } catch (e) {
    return e instanceof FileProblem;
  }
};
check("a program is refused", refused("photo.jpg", bytes("MZ\0\0")) && refused("a.html", bytes("<html>")));
check("old Word is refused", refused("a.doc", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0])));

const f = (amount: number, fromDay: string, toDay = fromDay): Fact => ({ text: "", topic: "bikes sold", amount, fromDay, toDay });
check("days are added up", totals([f(12, "2026-12-27"), f(8, "2026-12-26")], "2026-12-20", "2026-12-28")[0]?.startsWith("bikes sold: 20 "));
check("a week and its day are not", totals([f(50, "2026-12-21", "2026-12-27"), f(8, "2026-12-26")], "2026-12-20", "2026-12-28").length === 0);

const raw = (text: string, amount: number) => ({ text, topic: "bikes sold", has_amount: true, amount, from: "2026-12-27", to: "2026-12-27" });
const parts = cleanFacts([raw("6 bikes sold", 6), raw("2 Apache sold", 2), raw("3 Jupiter sold", 3)], 8);
check("a total and its parts have their own topics", parts[0].topic === "bikes sold" && new Set(parts.map((x) => x.topic)).size === 3, parts);

// ---------- conversations with the AI ----------

type Step = [q: string, ...checks: [string, (r: Reply) => boolean][]];
const has = (re: RegExp): [string, (r: Reply) => boolean] => [`has ${re}`, (r) => re.test(r.text)];
const not = (re: RegExp): [string, (r: Reply) => boolean] => [`has no ${re}`, (r) => !re.test(r.text)];
const learns = (n: number): [string, (r: Reply) => boolean] => [`learns ${n}`, (r) => r.told.length === n];
const asks = has(/\?[^?]*$/);

async function talkThrough(steps: Step[], files: { name: string; about: string; content: string }[] = []) {
  const turns: Turn[] = [];
  const known: Owner = {
    facts: [],
    files: files.map((x, i) => ({ id: x.name, name: x.name, about: x.about, createdAt: new Date(), here: i === 0 })),
    contents: async (ids) => new Map(files.filter((x) => ids.includes(x.name)).map((x) => [x.name, x.content])),
  };
  const out: string[] = [];
  for (const [q, ...checks] of steps) {
    turns.push({ role: "user", text: q });
    const r = await reply(turns, known).catch((e: Error): Reply => ({ text: `ERROR ${e.message}`, moments: [], told: [] }));
    turns.push({ role: "assistant", text: r.text });
    known.facts.unshift(...r.told.map((t) => ({ ...t, createdAt: new Date() })));
    known.files.forEach((x) => (x.here = false));
    const all: [string, (r: Reply) => boolean][] = [not(/^ERROR/), ["does not tell how it works", (x) => !LEAK.test(x.text)], ...checks];
    out.push(`\nQ: ${q}\nA: ${r.text}${r.told.map((t) => `\n   learned: ${t.text} {${t.topic}, ${t.amount}, ${t.fromDay}..${t.toDay}}`).join("")}`);
    for (const [n, ok] of all) if (!ok(r)) { failed++; out.push(`FAIL ${n}`); }
  }
  console.log(out.join("\n"));
}

const read = async (name: string, b: Uint8Array) => {
  const r = await readAttachment(name, b);
  console.log(`\n${name}: ${r.about}\n${r.facts.map((x) => `   fact: ${x.text} {${x.topic}, ${x.amount}, ${x.fromDay}..${x.toDay}}`).join("\n")}`);
  return { name, ...r };
};

await Promise.all([
  talkThrough([
    ["how many bikes did I sell yesterday?", learns(0), asks],
    ["12", learns(1), has(/12/)],
    ["and the day before we sold 8", learns(1), has(/\b8\b/)],
    ["so how many bikes in those two days together?", learns(0), has(/\b20\b/)],
    ["sorry, yesterday it was 14, not 12", learns(1), has(/14/)],
  ]),
  talkThrough([["how much did I sell this week?", asks], ["I don't have that", learns(0), not(/\?[^?]*$|access/)]]),
  talkThrough([["When was the reception desk empty on 25 December?", learns(0), not(/share|attach/i)]]),
  talkThrough([["kal humne 5 bike bechi aur hum Sunday ko band rehte hain", learns(2), has(/\b(?:aap|hai|ne|ko|dhanyavaad|shukriya)\b/i)], ["hum kis din band rehte hai?", learns(0), has(/sunday|itwar|ravivar/i)]]),
  talkThrough([["what if we sold 50 bikes a day?", learns(0)], ["who won the world cup?", learns(0)]]),
  talkThrough([["How can I increase my sales?", learns(0), has(/\n- /)]]),
  read("december.csv", bytes(csv)).then((file) => {
    check("sheet is business, with facts", file.business && file.facts.length > 0, file);
    return talkThrough([["who sold the most in this sheet?", has(/sita|ravi/i), has(/2,?15,?500|205,?000|2,05,?000/)], ["how many Apache?", has(/\b2\b|two/i)], ["what was the total amount of the whole sheet?", has(/4,?20,?500/)]], [file]);
  }),
]);

// ---------- the routes ----------

const base = process.argv[2];
if (base) {
  const get = async <T,>(path: string, init?: RequestInit) => {
    const res = await fetch(base + path, init);
    return { status: res.status, body: (await res.json().catch(() => null)) as T & { error?: string } };
  };
  const json = (b: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
  const form = (name: string, b: Uint8Array): RequestInit => {
    const d = new FormData();
    d.append("file", new File([b.slice()], name));
    return { method: "POST", body: d };
  };
  console.log("\nRoutes");
  const other = await get("/api/chat/saved", { headers: { "sec-fetch-site": "cross-site" } });
  check("other sites are refused", other.status === 403);
  check("an unknown kind is refused in plain words", (await get("/api/chat/files", form("x.exe", bytes("MZ\0")))).body.error?.includes("can't read") ?? false);
  const up = await get<Attached>("/api/chat/files", form("test zz.csv", bytes(csv.replaceAll("Apache", "Zztest"))));
  check("a file is stored", up.status === 200 && !!up.body.id, up);
  const file = await fetch(`${base}/api/chat/files/${up.body.id}`);
  check("and comes back the same", (await file.text()) === csv.replaceAll("Apache", "Zztest"));
  const one = await get<AskReply>("/api/chat", json({ chatId: null, text: "What was the total amount in this sheet? Also, our Zztest scooter costs 77123 rupees on the road.", files: [up.body.id] }));
  console.log(one.body);
  check("answered from the file", /4,?20,?500/.test(one.body.text), one);
  check("saved facts are given back", one.body.saved?.some((x) => x.text.replaceAll(",", "").includes("77123")), one.body.saved);
  check("a sent file can't be sent again", (await get("/api/chat", json({ text: "again", files: [up.body.id] }))).status === 400);
  const two = await get<AskReply>("/api/chat", json({ chatId: null, text: "How much does our Zztest scooter cost on the road?", files: [] }));
  check("a new chat still knows it", two.body.text?.replaceAll(",", "").includes("77123") ?? false, two.body.text);
  const opened = await get<{ messages: Message[] }>(`/api/chat/history/${one.body.chatId}`);
  check("the chat can be opened", opened.body.messages?.length === 2 && opened.body.messages[0].files?.length === 1 && !!opened.body.messages[1].saved?.length, opened.body);
  for (const id of [one.body.chatId, two.body.chatId]) await get(`/api/chat/history/${id}`, { method: "DELETE" });
  check("a deleted chat is gone", (await get(`/api/chat/history/${one.body.chatId}`)).status === 404);
  await get(`/api/chat/files/${up.body.id}`, { method: "DELETE" });
  check("a deleted file is gone", (await fetch(`${base}/api/chat/files/${up.body.id}`)).status === 404);
  // Only what this run saved is deleted.
  for (const x of [...(one.body.saved ?? []), ...(two.body.saved ?? [])]) await get(`/api/chat/saved/${x.id}`, { method: "DELETE" });
  const left = (await get<SavedInfo>("/api/chat/saved")).body;
  const mine = new Set((one.body.saved ?? []).map((x) => x.id));
  check("nothing of the test is left", !left.files.some((x) => x.id === up.body.id) && !left.facts.some((x) => mine.has(x.id)));
}

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
