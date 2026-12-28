// Test of the Search page's logic with real questions on the real data (about 1 cent per question at most):
//   npx tsx --env-file=.env.local scripts/test-search.mts ["your own search"]
// Prints the first results of each: the order is checked here, whether a note fits is for a person to judge.
import { runSearch, type Hit } from "../lib/search";

const own = process.argv[2];
const searches: [string, RegExp | null][] = own
  ? [[own, null]]
  : [
      ["people sitting on the bike", /(?:sit|seated|astride)[^.]*(?:motorcycle|scooter|bike)/i],
      ["bike par baitha hua aadmi", /(?:sit|seated|astride)[^.]*(?:motorcycle|scooter|bike)/i],
      ["someone walking up the stairs", /up the (?:stairs|steps)|(?:climb|ascend)/i],
      ["man in a yellow sweater", /yellow/i],
      ["woman working with papers", /wom[ae]n|female|\bshe\b|\bher\b/i],
      ["reception desk par koi nahi hai", /no one|nobody|empty|no staff|unattended/i],
      ["more than three people at the desk", null],
      ["an elephant in the showroom", null],
    ];

let failed = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failed++;
  return ok ? "" : `\n   FAIL ${what}`;
};
const when = (h: Hit) => new Date((h.bestAt ?? h.start) * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

const order = { clear: 0, possible: 1, similar: 2 };
for (const [q, fits] of searches) {
  const t = Date.now();
  const { hits, checked, more } = await runSearch({ q });
  const n = (m: Hit["match"]) => hits.filter((h) => h.match === m).length;
  let out = `\n"${q}" (${((Date.now() - t) / 1000).toFixed(1)} s): ${n("clear")} clear, ${n("possible")} possible, ${n("similar")} similar${more ? ", more exist" : ""}`;
  for (const h of [...hits.filter((x) => x.match === "clear").slice(0, 4), ...hits.filter((x) => x.match === "possible").slice(0, 2)]) out += `\n   ${h.match}${h.sure ? " (twice)" : ""} ${when(h)} ${h.cameraName}: ${h.text.slice(0, 200)}`;
  out += check(checked, "the notes were judged");
  out += check(hits.every((h, i) => !i || order[hits[i - 1].match] <= order[h.match]), "clear, then possible, then similar");
  out += check(new Set(hits.map((h) => `${h.streamId}-${h.start}`)).size === hits.length, "no moment twice");
  if (fits) {
    out += check(n("clear") > 0, "there is a clear match");
    const wrong = hits.filter((h) => h.match === "clear" && !fits.test(h.text));
    // The AI judges the notes, so now and then one slips through.
    out += check(wrong.length <= n("clear") * 0.1, `at least 9 of 10 clear matches say it: ${wrong[0]?.text}`);
  }
  if (q.includes("elephant")) out += check(n("clear") + n("possible") === 0, "nothing is called a match");
  console.log(out);
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
