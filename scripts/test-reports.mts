// Checks the business reports without a database or AI: reading descriptions, day figures, and the rules
// for the AI's words. Run: npx tsx scripts/test-reports.mts
import assert from "node:assert/strict";
import { bikeInterestIn, customersIn, dayFigures, deskEmptyIn, type Seen } from "../lib/report/figures";
import { buildData } from "../lib/report/summary";
import { checked, checker, ownWords, plainWords } from "../lib/report/words";
import { renderReport } from "../lib/report/pdf";
import { emptyHours } from "../lib/chat/facts";

let n = 0;
const is = (a: unknown, b: unknown, what: string) => (assert.deepEqual(a, b, what), n++);

// Reading descriptions
is(customersIn("Two staff members are seated and one customer stands at the counter. The customer hands over papers.", 3), 1, "same customer once");
is(customersIn("Three customers are at the counter while another customer waits. A staff member is seated.", 5), 4, "adds up");
is(customersIn("There are no customers at the counter.", 2), 0, "none");
is(customersIn("Two staff members and several customers are present.", 3), 1, "never more than the people left after staff");
is(deskEmptyIn("There is no one at the reception desk.", 1), true, "desk empty");
is(deskEmptyIn("A staff member is at the reception desk. No one is on the stairs or ramp.", 1), false, "stairs are not the desk");
is(deskEmptyIn("The reception area is empty, no people.", 0), true, "empty");
is(bikeInterestIn("One customer is sitting on a motorcycle near the sales desk."), true, "bike");
is(bikeInterestIn("No one is currently touching or sitting on the display motorcycles."), false, "no bike");
is(bikeInterestIn("People are sitting on chairs. Motorcycles are parked."), false, "chairs");
is(bikeInterestIn("A woman is walking through the aisle holding a phone, while several motorcycles are displayed."), false, "phone, not bike");
{
  // One picture every 10 s; "x" = the note says someone sits on a bike.
  const start = Date.parse("2026-12-27T12:00:00+05:30") / 1000;
  const floor = (marks: string): Seen[] =>
    [...marks].map((m, i) => ({ at: start + i * 10, people: 1, night: false, text: m === "x" ? "One person is sitting on a motorcycle." : "One person is walking." }));
  const bikes = (marks: string) => dayFigures("2026-12-27", "floor", floor(marks), 9, 19).hours[12].bikes;
  is(bikes("..x......"), 0, "a bike seen once does not count");
  is(bikes("..xx....."), 20, "a bike seen twice in a row counts");
  is(bikes("..x.x...."), 20, "one picture may be missing in between");
  is(bikes("..x....x."), 0, "two single ones far apart do not count");
}

// A made-up day: open 8:00–19:00, desk empty 13:00–13:20, no records 15:00–16:00.
function madeUp(day: string, people = 3): Seen[] {
  const start = Date.parse(`${day}T00:00:00+05:30`) / 1000;
  const out: Seen[] = [];
  for (let s = 0; s < 86_400; ) {
    const h = s / 3600;
    const night = h < 8 || h >= 19;
    const gone = night || h < 9 || (h >= 13 && h < 13 + 1 / 3);
    if (h < 15 || h >= 16) {
      out.push({
        at: start + s,
        night,
        people: gone ? 0 : people,
        text: gone ? "The area is empty, no people. No one at the reception desk." : "A staff member is at the reception desk. Two customers are standing at the counter.",
      });
    }
    s += night ? 600 : 60;
  }
  return out;
}
const d1 = dayFigures("2026-12-24", "desk", madeUp("2026-12-24"), 9, 19);
is([d1.lightsOn, d1.first, d1.last, d1.lightsOff], [480, 540, 1139, 1140], "times of the day");
is(d1.missing, [{ from: 899, to: 960 }], "missing hour");
is(d1.gaps, [{ from: 780, to: 800 }], "desk gap");
is(Math.round(d1.hours[13].empty / 60), 20, "empty minutes");
is(d1.hours[15].recorded, 0, "a missing hour is not an empty hour");
is(d1.night.people, [], "nobody at night");

{
  // The evening of 30 December: pictures a minute or more apart, people in every second one, lamps going off.
  const evening = (marks: [string, number, boolean][]) => {
    const s = (t: string) => Date.parse(`2026-12-30T${t}+05:30`) / 1000;
    const early = madeUp("2026-12-30").filter((x) => x.at < s("19:00:00")).map((x) => ({ ...x, text: "x" }));
    const until: Seen[] = [];
    for (let at = s("19:00:00"); at < s("21:00:00"); at += 60) until.push({ at, people: 0, night: false, text: "x" });
    const dark: Seen[] = [];
    for (let at = s("21:14:00"); at < s("23:59:00"); at += 600) dark.push({ at, people: 0, night: true, text: "x" });
    return dayFigures("2026-12-30", "floor", [...early, ...until, ...marks.map(([t, people, night]) => ({ at: s(t), people, night, text: "x" })), ...dark], 9, 19);
  };
  const real = evening([
    ["21:03:27", 1, false], ["21:04:27", 1, false], ["21:05:37", 3, true], ["21:06:37", 0, false], ["21:08:57", 2, true],
    ["21:09:57", 0, false], ["21:11:07", 2, false], ["21:12:07", 0, false], ["21:13:07", 1, true], ["21:13:27", 1, true],
  ]);
  is([real.last, real.lightsOff], [1271, 1273], "people in and out of view until the lights go off");
  const odd = evening([["21:03:27", 1, false], ["21:04:27", 1, false], ["21:05:37", 0, false], ["21:06:37", 0, false], ["21:07:37", 0, false], ["21:09:57", 2, false], ["21:11:07", 0, false], ["21:12:07", 0, false]]);
  is(odd.last, 1265, "one odd record long after the last person does not count");
}

const closed = dayFigures("2026-12-25", "desk", madeUp("2026-12-25", 0).map((x) => ({ ...x, people: 0, text: "The area is empty, no people." })), 9, 19);
const data = buildData("monthly", "2026-12-24", "2026-12-25", new Map([["kavach-site2/ch8", [d1, closed]]]), new Map(), []);
is(data.areas[0].open, 1, "a closed day does not count");
is(data.notes.some((x) => x.includes("closed on 25 December")), true, "closed day is named");
is(data.without.length, 1, "area without figures is named");

// The chat is told when the desk needs cover: not in the busiest hour
is(Object.values(emptyHours(data.areas[0])), ["1–2 PM: 20 min. In all other hours hardly ever empty."], "empty hours are named");

// Our own sentences must pass our own rules
const own = plainWords(data);
is(checked(own, data).problems, [], "own words pass");

const late = structuredClone(data);
late.areas[0].times.steady = { at: 563, days: 1 };
is(ownWords(late)[0].hoursMean.includes("but the desk was staffed without breaks only from 9:23 AM"), true, "late desk is called late");
is(ownWords(data)[0].hoursMean.includes("before or with the first customer"), true, "desk in time is called in time");

// Things the AI has really written, or could
const check = checker(data);
const bad = (text: string, o = {}) => (assert.ok(check(text, o), `should be refused: ${text}`), n++);
const good = (text: string, o = {}) => is(check(text, o), null, `should pass: ${text}`);
bad("The camera saw 3.0 people.");
bad("Our AI found a quiet morning.");
bad("Ten or more people were there for over 83% of the time.");
bad("The peak crowd was 3 customers at once.");
bad("This left customers waiting at the desk.");
bad("Staff did not arrive by 9:00 AM.");
bad("The desk was empty, below your target.");
bad("Little time with bikes.");
bad("Encourage visitors to increase interaction time with the bikes.");
bad("Three customers were on the floor.", { floor: true });
bad("Set up a way to monitor the reception desk.", { plan: true });
bad("Turn the lights on later.", { plan: true });
good("The first customer was seen at 9:00 AM.");
good("Have the desk ready by 8:45 AM.", { plan: true });
is(checked({ ...own, week: own.week.map((x) => `Tuesday: ${x}`) }, data).words.week, own.week, "weekdays are not repeated");
is(checked({ ...own, week: own.week.map((x) => `Mon 28 Dec: ${x}`) }, data).words.week, own.week, "dates are not repeated");

const pdf = await renderReport(data, own);
is(pdf.subarray(0, 5).toString(), "%PDF-", "makes a PDF");
console.log(`${n} checks passed`);
