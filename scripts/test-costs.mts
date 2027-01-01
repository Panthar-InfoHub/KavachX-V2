// Free, no database: how a day's cost is split between the two AIs.   npx tsx scripts/test-costs.mts
process.env.DATABASE_URL ??= "postgresql://nobody:none@localhost/none";
const { costDay } = await import("../lib/costs");
const u = { day: "2027-01-02", usd: 1, calls: 100, seconds: 86_400 };
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 0.001;
const checks: [string, boolean][] = [
  ["one AI, both tabs: the whole cost", near(costDay(u, { 1: 100 })?.rupees, 92.4)],
  ["AI 2 tab on a day of AI 1: nothing", costDay(u, { 1: 100 }, 2) === null],
  ["AI 2 all day: the whole cost", near(costDay(u, { 2: 100 }, 2)?.rupees, 92.4) && costDay(u, { 2: 100 }, 1) === null],
  ["mixed day: the shares add up", near(costDay(u, { 1: 25, 2: 75 }, 1)!.rupees + costDay(u, { 1: 25, 2: 75 }, 2)!.rupees, 92.4)],
  ["mixed day: marked as about", costDay(u, { 1: 25, 2: 75 }, 2)!.part && !costDay(u, { 1: 25, 2: 75 })!.part],
  ["no notes: counted for AI 1", costDay(u, {}, 1) !== null && costDay(u, {}, 2) === null],
];
for (const [name, ok] of checks) console.log(ok ? "ok  " : "FAIL", name);
process.exit(checks.every((c) => c[1]) ? 0 : 1);
