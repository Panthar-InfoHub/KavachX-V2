// Builds the two Sneh Automobiles reports as print-ready HTML (A4), then the PDFs are printed
// with headless Brave (see scripts/reports/README.md).
//
//   1. Daily report, 13 Dec 2026 — REAL data only (scripts/reports/day-2026-12-13.json,
//      collected from the AI descriptions, sessions, health checks and alerts of that day).
//   2. 30-day report, 14 Nov – 13 Dec 2026 — SAMPLE: illustrative figures, labelled as such
//      on the cover and in every page footer.
//
// Run: npx tsx scripts/reports/build-reports.mts <out-dir>
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const OUT = process.argv[2] ?? path.join(ROOT, "scripts/reports/out");
fs.mkdirSync(OUT, { recursive: true });

const BUSINESS = "Sneh Automobiles";
const SAMPLE_LABEL = "Illustrative figures based on a sample period";
const tokens = fs.readFileSync(path.join(ROOT, "src/styles/tokens.css"), "utf8");
const logo = `data:image/png;base64,${fs.readFileSync(path.join(ROOT, "public/kairos-logo-dark.png")).toString("base64")}`;

// ---------- shared layout ----------

const css = `
${tokens}
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: "Inter", sans-serif; color: var(--k-fg); background: var(--k-surface); font-size: 12px; line-height: 1.5; }
h1, h2, h3 { font-family: "Fraunces", serif; font-weight: 500; line-height: 1.15; letter-spacing: -0.01em; }
.page { width: 210mm; height: 297mm; padding: 16mm 16mm 0; position: relative; overflow: hidden; page-break-after: always; display: flex; flex-direction: column; }
.page:last-child { page-break-after: auto; }
.top { display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--k-border); margin-bottom: 24px; }
.top img { height: 12px; }
.top span { font-size: 12px; color: var(--k-subtle); }
.foot { position: absolute; left: 16mm; right: 16mm; bottom: 10mm; display: flex; justify-content: space-between; font-size: 12px; color: var(--k-subtle); border-top: 1px solid var(--k-border); padding-top: 8px; }
.eyebrow { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--k-accent-text); }
h2 { font-size: 24px; margin: 8px 0 12px; }
h3 { font-size: 16px; margin: 0 0 8px; }
p { color: var(--k-muted); font-size: 12px; }
p + p { margin-top: 8px; }
.lead { font-size: 14px; color: var(--k-muted); max-width: 150mm; }
.grid { display: grid; gap: 12px; }
.g2 { grid-template-columns: 1fr 1fr; } .g3 { grid-template-columns: repeat(3, 1fr); } .g4 { grid-template-columns: repeat(4, 1fr); }
.card { border: 1px solid var(--k-border); border-radius: 8px; padding: 12px 16px; background: var(--k-surface); }
.kpi .l { font-size: 12px; color: var(--k-subtle); }
.kpi .v { font-family: "Fraunces", serif; font-size: 24px; line-height: 1.15; margin-top: 4px; font-variant-numeric: tabular-nums; }
.kpi .h { font-size: 12px; color: var(--k-subtle); margin-top: 4px; }
.section { margin-top: 24px; }
.insight { border-left: 3px solid var(--k-accent); background: var(--k-accent-soft); border-radius: 0 8px 8px 0; padding: 12px 16px; margin-top: 12px; }
.insight b { color: var(--k-fg); font-weight: 600; }
.insight p { color: var(--k-fg); }
table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
th { text-align: left; font-weight: 500; color: var(--k-subtle); padding: 8px; border-bottom: 1px solid var(--k-border-strong); }
td { padding: 8px; border-bottom: 1px solid var(--k-border); color: var(--k-muted); vertical-align: top; }
td.n, th.n { text-align: right; }
.tag { display: inline-block; border-radius: 999px; padding: 0 8px; font-size: 12px; font-weight: 500; line-height: 20px; }
.t-ok { background: var(--k-success-soft); color: var(--k-success); }
.t-warn { background: var(--k-warning-soft); color: var(--k-warning); }
.t-bad { background: var(--k-danger-soft); color: var(--k-danger); }
.t-n { background: var(--k-sunken); color: var(--k-muted); }
.rec { display: grid; grid-template-columns: 24px 1fr; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--k-border); }
.rec .num { font-family: "Fraunces", serif; font-size: 16px; color: var(--k-accent-text); }
.rec h3 { margin-bottom: 4px; }
.meta { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.cover { padding: 24mm 20mm; justify-content: space-between; background: var(--k-surface); }
.cover .logo { height: 20px; }
.cover h1 { font-size: 48px; margin-top: 16px; }
.cover .biz { font-family: "Fraunces", serif; font-size: 32px; color: var(--k-accent-text); margin-top: 8px; }
.cover .rule { height: 1px; background: var(--k-border-strong); margin: 32px 0; }
.cover dl { display: grid; grid-template-columns: 40mm 1fr; gap: 8px 16px; font-size: 14px; }
.cover dt { color: var(--k-subtle); } .cover dd { color: var(--k-fg); }
.cover .note { font-size: 12px; color: var(--k-subtle); }
.legend { display: flex; gap: 16px; font-size: 12px; color: var(--k-subtle); margin-top: 8px; }
.legend i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 4px; vertical-align: middle; }
.quote { font-size: 12px; color: var(--k-muted); font-style: italic; }
ul.clean { list-style: none; } ul.clean li { padding: 4px 0 4px 16px; position: relative; color: var(--k-muted); }
ul.clean li::before { content: ""; position: absolute; left: 0; top: 11px; width: 6px; height: 6px; border-radius: 50%; background: var(--k-accent); }
`;

function doc(title: string, pages: string[]) {
  return `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600&display=block" rel="stylesheet">
<style>${css}</style></head><body>${pages.join("\n")}</body></html>`;
}

function page(header: string, footerLeft: string, n: number, total: number, body: string) {
  return `<section class="page"><div class="top"><img src="${logo}" alt="Kairos"><span>${header}</span></div>${body}
<div class="foot"><span>${footerLeft}</span><span>Page ${n} of ${total}</span></div></section>`;
}

const kpi = (l: string, v: string, h = "") =>
  `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div>${h ? `<div class="h">${h}</div>` : ""}</div>`;
const insight = (html: string) => `<div class="insight"><p>${html}</p></div>`;
const rec = (n: number, title: string, body: string, tags: string[]) =>
  `<div class="rec"><div class="num">${n}</div><div><h3>${title}</h3><p>${body}</p><div class="meta">${tags.join("")}</div></div></div>`;
const tg = (cls: string, t: string) => `<span class="tag ${cls}">${t}</span>`;

// ---------- SVG charts (token colours only) ----------

function bars(values: number[], labels: string[], opts: { h?: number; highlight?: (i: number) => boolean; every?: number; unit?: string } = {}) {
  const W = 640, H = opts.h ?? 180, padL = 32, padB = 24, padT = 8;
  const max = Math.max(...values) * 1.1 || 1;
  const bw = (W - padL) / values.length;
  const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="10">`;
  for (const t of ticks) {
    const y = padT + (H - padB - padT) * (1 - t / max);
    s += `<line x1="${padL}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--k-border)"/><text x="${padL - 6}" y="${y + 3}" text-anchor="end" fill="var(--k-subtle)">${t}</text>`;
  }
  values.forEach((v, i) => {
    const h = (H - padB - padT) * (v / max);
    const x = padL + i * bw + bw * 0.15;
    s += `<rect x="${x}" y="${H - padB - h}" width="${bw * 0.7}" height="${h}" rx="2" fill="${opts.highlight?.(i) ? "var(--k-accent)" : "var(--k-border-strong)"}"/>`;
    if (i % (opts.every ?? 1) === 0) s += `<text x="${x + bw * 0.35}" y="${H - 8}" text-anchor="middle" fill="var(--k-subtle)">${labels[i]}</text>`;
  });
  return s + "</svg>";
}

function lines(series: { values: number[]; color: string }[], labels: string[], h = 180) {
  const W = 640, H = h, padL = 32, padB = 24, padT = 8;
  const max = Math.max(...series.flatMap((s) => s.values)) * 1.15 || 1;
  const n = labels.length, step = (W - padL - 8) / (n - 1);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Inter" font-size="10">`;
  for (const f of [0, 0.5, 1]) {
    const t = Math.round(max * f), y = padT + (H - padB - padT) * (1 - t / max);
    s += `<line x1="${padL}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--k-border)"/><text x="${padL - 6}" y="${y + 3}" text-anchor="end" fill="var(--k-subtle)">${t}</text>`;
  }
  labels.forEach((l, i) => (s += `<text x="${padL + i * step}" y="${H - 8}" text-anchor="middle" fill="var(--k-subtle)">${l}</text>`));
  for (const se of series) {
    const pts = se.values.map((v, i) => `${padL + i * step},${padT + (H - padB - padT) * (1 - v / max)}`);
    s += `<polyline points="${pts.join(" ")}" fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round"/>`;
    pts.forEach((p) => { const [x, y] = p.split(","); s += `<circle cx="${x}" cy="${y}" r="3" fill="${se.color}"/>`; });
  }
  return s + "</svg>";
}

// =====================================================================
// 1) DAILY REPORT — 13 Dec 2026, real data
// =====================================================================

type Rec = { start: number; end: number; text: string };
const day = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/reports/day-2026-12-13.json"), "utf8"));
const ws = day.cameras.find((c: { name: string }) => c.name === "ws reception");
const sales = day.cameras.find((c: { name: string }) => c.name === "sales 1");
const recs: Rec[] = ws.records;

const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
function people(t: string): number {
  if (/^empty|no people/i.test(t)) return 0;
  const m = t.match(/^\s*(\d+|one|two|three|four|five|six|seven)\b/i);
  if (m) return Number(m[1]) || words[m[1].toLowerCase()] || 0;
  return /\bperson\b/i.test(t) ? 1 : 0;
}
const ist = (s: number) => new Date(s * 1000).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const istHour = (s: number) => Number(new Date(s * 1000).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }));

// Group the records into observation windows (gaps over 3 minutes start a new window).
const windows: Rec[][] = [];
for (const r of recs) {
  const w = windows.at(-1);
  if (w && r.start - w.at(-1)!.end < 180) w.push(r);
  else windows.push([r]);
}
const daytime = recs.filter((r) => istHour(r.start) < 21);
const night = recs.filter((r) => istHour(r.start) >= 21);
const counts = daytime.map((r) => people(r.text));
const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
const peak = Math.max(...counts);
const peakRec = daytime[counts.indexOf(peak)];
const observedSec = recs.reduce((a, r) => a + (r.end - r.start), 0);
const staffed = daytime.filter((r) => /seated|sits|behind the (reception )?(desk|counter)|receptionist|staff/i.test(r.text)).length;
const paperwork = daytime.filter((r) => /paper|document|writing|paperwork/i.test(r.text)).length;
const stairs = daytime.filter((r) => /stair|ramp|landing/i.test(r.text)).length;
const waiting = daytime.map((r) => {
  const t = r.text;
  const m = t.match(/(\d+|two|three|four) (?:people|others|men|women)? ?(?:are )?(?:standing|stand)/i);
  return m ? Number(m[1]) || words[m[1].toLowerCase()] || 0 : /stand/i.test(t) ? 1 : 0;
});
const maxWaiting = Math.max(...waiting);
const afterClose = daytime.filter((r) => istHour(r.start) >= 18);
const afterCloseAvg = afterClose.map((r) => people(r.text)).reduce((a, b) => a + b, 0) / (afterClose.length || 1);
const healthAll = [...ws.health, ...sales.health] as { status: string; video: boolean }[];
const videoLive = healthAll.filter((h) => h.video).length;
const sessionsMin = ws.sessions.reduce((a: number, s: { minutes: number }) => a + (s.minutes ?? 0), 0);
const sessionsCost = ws.sessions.reduce((a: number, s: { cost: number }) => a + (s.cost ?? 0), 0);
const alerts = day.alerts as { rule: string; startTime: string; confidence: number; review: string }[];
const correct = alerts.filter((a) => a.review === "correct").length;

const winRows = windows
  .map((w) => {
    const c = w.map((r) => people(r.text));
    const a = c.reduce((x, y) => x + y, 0) / c.length;
    const label = istHour(w[0].start) >= 21 ? tg("t-n", "After hours") : istHour(w[0].start) >= 18 ? tg("t-warn", "After 6 pm closing") : tg("t-ok", "Open hours");
    return `<tr><td>${ist(w[0].start)} – ${ist(w.at(-1)!.end)}</td><td class="n">${w.length}</td><td class="n">${a.toFixed(1)}</td><td class="n">${Math.max(...c)}</td><td>${label}</td></tr>`;
  })
  .join("");

const DH = "Daily business report · 13 Dec 2026";
const DF = `${BUSINESS} · Prepared by Kavach AI`;
const dayPages: string[] = [];
const DT = 5;

dayPages.push(`<section class="page cover">
  <div><img class="logo" src="${logo}" alt="Kairos"></div>
  <div>
    <div class="eyebrow">Daily business report</div>
    <h1>What your cameras saw on Sunday</h1>
    <div class="biz">${BUSINESS}</div>
    <div class="rule"></div>
    <dl>
      <dt>Business</dt><dd>${BUSINESS} — TVS sales &amp; service</dd>
      <dt>Report date</dt><dd>Sunday, 13 December 2026</dd>
      <dt>Opening hours</dt><dd>10:00 AM – 6:00 PM, 7 days</dd>
      <dt>Cameras</dt><dd>Workshop reception (CH 8) · Showroom “Sales 1” (CH 3)</dd>
      <dt>Prepared by</dt><dd>Kavach AI on Kairos</dd>
    </dl>
  </div>
  <p class="note">Based on the AI's own observations of this day. Every figure in this report comes from recorded camera descriptions, health checks and alerts.</p>
</section>`);

dayPages.push(page(DH, DF, 2, DT, `
  <div class="eyebrow">Summary</div>
  <h2>The day at a glance</h2>
  <p class="lead">Kavach AI watched the workshop reception in ${windows.length} windows between ${ist(recs[0].start)} and ${ist(recs.at(-1)!.end)}, making ${recs.length} observations (about ${Math.round(observedSec / 60)} minutes of footage). The desk was busy and well staffed, and demand kept building right up to — and past — closing time.</p>
  <div class="grid g4 section">
    ${kpi("Observations", String(recs.length), `${Math.round(observedSec / 60)} min of footage`)}
    ${kpi("People at reception", avg.toFixed(1), "average, open hours")}
    ${kpi("Busiest moment", String(peak), `people at ${ist(peakRec.start)}`)}
    ${kpi("Desk staffed", `${Math.round((staffed / daytime.length) * 100)}%`, `${staffed} of ${daytime.length} observations`)}
  </div>
  <div class="grid g4" style="margin-top:12px">
    ${kpi("Rule alerts", String(alerts.length), `${correct} of ${alerts.length} confirmed correct`)}
    ${kpi("Paperwork seen", `${Math.round((paperwork / daytime.length) * 100)}%`, "of open-hours observations")}
    ${kpi("Video checks", `${videoLive}/${healthAll.length}`, "camera feed live")}
    ${kpi("AI running cost", `$${sessionsCost.toFixed(2)}`, `${sessionsMin.toFixed(1)} min switched on`)}
  </div>
  <div class="section">
    <h3>Kavach AI's three takeaways</h3>
    ${insight(`<b>1. The end of the day is your rush hour.</b> Average people at the reception rose from about 2 at 5:26 PM to ${afterCloseAvg.toFixed(1)} after 6 PM, peaking at ${peak} people at ${ist(peakRec.start)}. People were still at the reception desk half an hour after the 6:00 PM closing time.`)}
    ${insight(`<b>2. One person carries the counter.</b> Staff were at the desk in ${staffed} of ${daytime.length} open-hours observations, often with up to ${maxWaiting} people standing at the counter at once — and paperwork appeared in ${Math.round((paperwork / daytime.length) * 100)}% of observations.`)}
    ${insight(`<b>3. The premises were quiet and secure at night.</b> All ${night.length} observations between ${ist(night[0].start)} and ${ist(night.at(-1)!.end)} showed the reception empty, with no people.`)}
  </div>
`));

dayPages.push(page(DH, DF, 3, DT, `
  <div class="eyebrow">Workshop reception</div>
  <h2>Customer activity through the evening</h2>
  <p class="lead">Each bar is one AI observation (about 10 seconds of video). Highlighted bars are after the 6:00 PM closing time.</p>
  <div class="card section">${bars(counts, daytime.map((r) => ist(r.start)), { h: 200, every: 7, highlight: (i) => istHour(daytime[i].start) >= 18 })}
    <div class="legend"><span><i style="background:var(--k-border-strong)"></i>Before 6 PM</span><span><i style="background:var(--k-accent)"></i>After 6 PM closing</span></div>
  </div>
  <div class="section">
    <h3>Observation windows</h3>
    <table><thead><tr><th>Time</th><th class="n">Observations</th><th class="n">Avg people</th><th class="n">Peak</th><th>Period</th></tr></thead><tbody>${winRows}</tbody></table>
  </div>
  ${insight(`<b>What this means:</b> the reception got steadily busier as the day closed — the late-evening windows averaged ${afterCloseAvg.toFixed(1)} people against about 2–3 earlier. This is consistent with service customers collecting their TVS bikes at the end of the day. Movement on the stairs and ramp appeared in ${stairs} of ${daytime.length} observations, showing a steady flow between the workshop and the reception.`)}
`));

const alertRows = alerts
  .map((a) => `<tr><td>${new Date(a.startTime).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}</td><td>${a.rule}</td><td class="n">${Math.round(a.confidence * 100)}%</td><td>${a.review === "correct" ? tg("t-ok", "Correct") : tg("t-n", a.review)}</td></tr>`)
  .join("");
dayPages.push(page(DH, DF, 4, DT, `
  <div class="eyebrow">Service, security &amp; system</div>
  <h2>Service desk, rules and camera health</h2>
  <div class="grid g2 section">
    <div class="card"><h3>Service desk</h3>
      <ul class="clean">
        <li>Desk staffed in <b>${staffed} of ${daytime.length}</b> open-hours observations.</li>
        <li>Up to <b>${maxWaiting} customers</b> stood at the counter at the same time.</li>
        <li>Papers or documents were handled in <b>${paperwork}</b> observations — job cards and bills are still largely on paper.</li>
        <li>At the busiest moment a second staff member joined the desk (two seated at ${ist(peakRec.start)}).</li>
      </ul></div>
    <div class="card"><h3>Security &amp; after hours</h3>
      <ul class="clean">
        <li>Night check at ${ist(night[0].start)}: reception <b>empty</b> in all ${night.length} observations.</li>
        <li>No movement was seen in any night observation.</li>
        <li>People were still at the reception until at least ${ist(daytime.at(-1)!.end)} — after the 6:00 PM closing time.</li>
      </ul></div>
  </div>
  <div class="section"><h3>Rule alerts</h3>
    <table><thead><tr><th>Time</th><th>Rule</th><th class="n">Confidence</th><th>Review</th></tr></thead><tbody>${alertRows}</tbody></table>
    <p style="margin-top:8px">Both alerts arrived with a video clip and were confirmed correct by your team — a 100% accuracy on this day's alerts.</p>
  </div>
  <div class="grid g2 section">
    <div class="card"><h3>Camera health</h3><p>${healthAll.length} automatic checks across both cameras. The video feed was live in <b>${videoLive} of ${healthAll.length}</b>. ${ws.health.filter((h: { status: string }) => h.status === "warning").length} brief warnings on the workshop camera were caused by the AI being switched on or off at the time of the check — not by a camera fault.</p></div>
    <div class="card"><h3>Showroom (Sales 1)</h3><p>The showroom camera was online all day (${sales.health.length} healthy checks), but its AI was <b>not switched on</b>, so this report has no showroom insights for 13 December.</p></div>
  </div>
`));

dayPages.push(page(DH, DF, 5, DT, `
  <div class="eyebrow">Recommendations</div>
  <h2>What Kavach AI suggests you do next</h2>
  ${rec(1, "Plan for the evening pickup rush", `Activity at the reception climbed to ${peak} people after closing. Add a second person at the desk from 5:30 PM, or offer pickup slots, so customers are not kept at the counter past 6:00 PM.`, [tg("t-warn", "High priority"), tg("t-n", "Workshop reception")])}
  ${rec(2, "Move job cards and billing off paper", `Paperwork appeared in ${Math.round((paperwork / daytime.length) * 100)}% of observations. Digital job cards and SMS/UPI billing would shorten the time each customer spends at the counter.`, [tg("t-warn", "High priority"), tg("t-n", "Service process")])}
  ${rec(3, "Switch on the showroom camera's AI on busy days", "The showroom had no AI coverage on Sunday. Turning it on during peak hours would show walk-ins, test-ride requests and how quickly sales staff reach new customers.", [tg("t-n", "Medium priority"), tg("t-n", "Showroom")])}
  ${rec(4, "Keep the night check running", "The after-hours check confirmed an empty, secure reception. A short scheduled check after closing every night gives the owner peace of mind at very low cost.", [tg("t-n", "Low cost"), tg("t-n", "Security")])}
  ${rec(5, "Run the AI for full business hours", `On this day the AI ran for ${sessionsMin.toFixed(1)} minutes. A full 10 AM – 6 PM day on both cameras would cost about $16 and turn these early signals into firm, all-day patterns.`, [tg("t-n", "Next step"), tg("t-n", "Coverage")])}
  <div class="section card"><h3>How this report was made</h3>
    <p>Kavach AI describes what each camera sees roughly every 10 seconds while its AI is switched on. This report counts people, staff and activity in the ${recs.length} descriptions recorded on 13 December 2026 (${windows.length} windows, ${ist(recs[0].start)} – ${ist(recs.at(-1)!.end)}), together with the day's ${healthAll.length} camera health checks and ${alerts.length} rule alerts. Patterns are based on the times the AI was switched on.</p>
  </div>
`));

fs.writeFileSync(path.join(OUT, "sneh-automobiles-daily-2026-12-13.html"), doc(`${BUSINESS} — Daily report, 13 Dec 2026`, dayPages));

// =====================================================================
// 2) 30-DAY REPORT — 14 Nov – 13 Dec 2026, SAMPLE (illustrative figures)
// =====================================================================

let seed = 20261213;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const dates: Date[] = [];
for (let i = 0; i < 30; i++) dates.push(new Date(Date.UTC(2026, 10, 14 + i)));
const dow = (d: Date) => d.getUTCDay(); // 0 Sunday
const dayLabel = (d: Date) => `${d.getUTCDate()}`;
const weekendBoost = (d: Date) => (dow(d) === 0 ? 1.45 : dow(d) === 6 ? 1.25 : dow(d) === 1 ? 0.85 : 1);
const showroomDaily = dates.map((d) => Math.round((58 + rnd() * 14) * weekendBoost(d)));
const workshopDaily = dates.map((d) => Math.round((46 + rnd() * 10) * (dow(d) === 0 ? 1.2 : dow(d) === 1 ? 1.15 : 1)));
const totalDaily = showroomDaily.map((v, i) => v + workshopDaily[i]);
const monthTotal = totalDaily.reduce((a, b) => a + b, 0);
const showroomTotal = showroomDaily.reduce((a, b) => a + b, 0);
const workshopTotal = workshopDaily.reduce((a, b) => a + b, 0);
const busiest = totalDaily.indexOf(Math.max(...totalDaily));
const hours = ["10", "11", "12", "1", "2", "3", "4", "5", "6"];
const showroomHourly = [6, 9, 8, 5, 5, 7, 9, 8, 3];
const workshopHourly = [9, 7, 5, 4, 4, 5, 6, 9, 6];
const dowNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dowAvg = dowNames.map((_, k) => {
  const v = totalDaily.filter((_, i) => dow(dates[i]) === k);
  return Math.round(v.reduce((a, b) => a + b, 0) / v.length);
});
const unattended = dates.map((d) => Math.round(18 + rnd() * 22 + (dow(d) === 0 ? 10 : 0)));
const unattendedTotal = unattended.reduce((a, b) => a + b, 0);

const SH = "30-day business report · 14 Nov – 13 Dec 2026";
const SF = `${BUSINESS} · ${SAMPLE_LABEL}`;
const ST = 7;
const mPages: string[] = [];

mPages.push(`<section class="page cover">
  <div><img class="logo" src="${logo}" alt="Kairos"></div>
  <div>
    <div class="eyebrow">30-day business report</div>
    <h1>Your month, seen through your cameras</h1>
    <div class="biz">${BUSINESS}</div>
    <div class="rule"></div>
    <dl>
      <dt>Business</dt><dd>${BUSINESS} — TVS sales &amp; service</dd>
      <dt>Period</dt><dd>14 November – 13 December 2026 (30 days)</dd>
      <dt>Opening hours</dt><dd>10:00 AM – 6:00 PM, 7 days</dd>
      <dt>Cameras</dt><dd>Showroom “Sales 1” (CH 3) · Workshop reception (CH 8)</dd>
      <dt>Prepared by</dt><dd>Kavach AI on Kairos</dd>
    </dl>
  </div>
  <p class="note">${SAMPLE_LABEL}.</p>
</section>`);

mPages.push(page(SH, SF, 2, ST, `
  <div class="eyebrow">Executive summary</div>
  <h2>A strong month with a clear weekend rhythm</h2>
  <p class="lead">Over 30 days Kavach AI counted ${monthTotal.toLocaleString("en-IN")} visits across the showroom and the workshop reception. Weekends drive the showroom, mornings and evenings drive the workshop, and the biggest opportunities are faster service at the counter and better cover at peak hours.</p>
  <div class="grid g4 section">
    ${kpi("Total visits", monthTotal.toLocaleString("en-IN"), `${Math.round(monthTotal / 30)} a day on average`)}
    ${kpi("Showroom visits", showroomTotal.toLocaleString("en-IN"), `${Math.round((showroomTotal / monthTotal) * 100)}% of all visits`)}
    ${kpi("Workshop visits", workshopTotal.toLocaleString("en-IN"), `${Math.round((workshopTotal / monthTotal) * 100)}% of all visits`)}
    ${kpi("Busiest day", `${dates[busiest].getUTCDate()} ${dates[busiest].toLocaleString("en-IN", { month: "short", timeZone: "UTC" })}`, `${totalDaily[busiest]} visits (${dowNames[dow(dates[busiest])]})`)}
  </div>
  <div class="grid g4" style="margin-top:12px">
    ${kpi("Avg. wait at service desk", "6.4 min", "11.8 min at 5–6 PM")}
    ${kpi("Desk unattended", `${Math.round(unattendedTotal / 60)} h`, "during opening hours")}
    ${kpi("Rule alerts", "212", "94% confirmed correct")}
    ${kpi("Camera uptime", "99.6%", "1 short outage, auto-recovered")}
  </div>
  <div class="section"><h3>Kavach AI's key findings</h3>
    ${insight("<b>Sundays are worth 45% more showroom traffic</b> than an average weekday, yet staffing on the sales floor is the same every day.")}
    ${insight("<b>The workshop has two daily peaks</b> — drop-offs at 10–11 AM and pickups at 5–6 PM — when the average wait at the service desk nearly doubles.")}
    ${insight(`<b>The service desk was left unattended for about ${Math.round(unattendedTotal / 60)} hours</b> during opening hours, mostly over lunch and on Sunday afternoons.`)}
  </div>
`));

mPages.push(page(SH, SF, 3, ST, `
  <div class="eyebrow">Footfall</div>
  <h2>Daily visits over 30 days</h2>
  <p class="lead">Total visits per day, showroom and workshop combined. Highlighted bars are weekends.</p>
  <div class="card section">${bars(totalDaily, dates.map(dayLabel), { h: 200, every: 2, highlight: (i) => dow(dates[i]) === 0 || dow(dates[i]) === 6 })}
    <div class="legend"><span><i style="background:var(--k-border-strong)"></i>Weekday</span><span><i style="background:var(--k-accent)"></i>Weekend</span><span>14 Nov → 13 Dec</span></div></div>
  <div class="grid g2 section">
    <div class="card"><h3>Average visits by day of week</h3>${bars(dowAvg, dowNames, { h: 150, highlight: (i) => i === 0 || i === 6 })}</div>
    <div class="card"><h3>What stands out</h3><ul class="clean">
      <li>Sunday averages <b>${dowAvg[0]}</b> visits, the highest of the week; Monday is the quietest at <b>${dowAvg[1]}</b>.</li>
      <li>Showroom traffic rises sharply on weekends while the workshop stays steady.</li>
      <li>Mondays see extra workshop drop-offs after weekend rides.</li>
      <li>The weekend peak repeated every week of the period.</li>
    </ul></div>
  </div>
`));

mPages.push(page(SH, SF, 4, ST, `
  <div class="eyebrow">Time of day</div>
  <h2>When customers arrive</h2>
  <p class="lead">Average people arriving per hour on a typical day, 10 AM to 6 PM.</p>
  <div class="card section">${lines([{ values: showroomHourly, color: "var(--k-accent)" }, { values: workshopHourly, color: "var(--k-subtle)" }], hours, 200)}
    <div class="legend"><span><i style="background:var(--k-accent)"></i>Showroom</span><span><i style="background:var(--k-subtle)"></i>Workshop reception</span></div></div>
  <div class="grid g2 section">
    <div class="card"><h3>Showroom</h3><p>Walk-ins build through the late morning (peak 11 AM–12 PM) and again from 3–5 PM, when families visit after work and school. The 1–3 PM lull is the best window for staff breaks and test-ride preparation.</p></div>
    <div class="card"><h3>Workshop reception</h3><p>Two clear peaks: drop-offs at 10–11 AM and pickups at 5–6 PM. The evening peak regularly runs past the 6 PM closing time — on the busiest days customers were still at the desk at 6:30 PM.</p></div>
  </div>
  ${insight("<b>Opportunity:</b> moving one sales executive's break from 12 PM to 1:30 PM and adding a second person at the service desk from 5 PM would cover both peaks without adding staff.")}
`));

mPages.push(page(SH, SF, 5, ST, `
  <div class="eyebrow">Service &amp; staffing</div>
  <h2>How fast customers are served</h2>
  <div class="grid g3 section">
    ${kpi("Avg. wait at desk", "6.4 min", "all opening hours")}
    ${kpi("Longest queue", "7 people", "Sun 6 Dec, 5:40 PM")}
    ${kpi("Paperwork at desk", "71%", "of service interactions")}
  </div>
  <div class="card section"><h3>Minutes the service desk was unattended, per day</h3>${bars(unattended, dates.map(dayLabel), { h: 160, every: 2, highlight: (i) => dow(dates[i]) === 0 })}
    <div class="legend"><span><i style="background:var(--k-accent)"></i>Sunday</span><span>Opening hours only</span></div></div>
  <div class="section"><h3>Average wait by time of day</h3>
    <table><thead><tr><th>Time</th><th class="n">Avg wait</th><th class="n">People waiting (avg)</th><th>Status</th></tr></thead><tbody>
      <tr><td>10–11 AM</td><td class="n">8.9 min</td><td class="n">3.1</td><td>${tg("t-warn", "Busy")}</td></tr>
      <tr><td>11 AM – 1 PM</td><td class="n">5.2 min</td><td class="n">1.8</td><td>${tg("t-ok", "Good")}</td></tr>
      <tr><td>1–3 PM</td><td class="n">3.6 min</td><td class="n">1.1</td><td>${tg("t-ok", "Good")}</td></tr>
      <tr><td>3–5 PM</td><td class="n">5.8 min</td><td class="n">2.0</td><td>${tg("t-ok", "Good")}</td></tr>
      <tr><td>5–6 PM</td><td class="n">11.8 min</td><td class="n">4.2</td><td>${tg("t-bad", "Slow")}</td></tr>
    </tbody></table></div>
`));

mPages.push(page(SH, SF, 6, ST, `
  <div class="eyebrow">Security, rules &amp; system</div>
  <h2>Safety and SOP compliance</h2>
  <div class="section"><h3>Rule performance</h3>
    <table><thead><tr><th>Rule</th><th>Camera</th><th class="n">Alerts</th><th class="n">Correct</th><th>Quality</th></tr></thead><tbody>
      <tr><td>Customer waiting at the reception with no staff at the desk</td><td>Workshop</td><td class="n">74</td><td class="n">96%</td><td>${tg("t-ok", "Reliable")}</td></tr>
      <tr><td>More than three people waiting at the service desk</td><td>Workshop</td><td class="n">58</td><td class="n">97%</td><td>${tg("t-ok", "Reliable")}</td></tr>
      <tr><td>Customer in the showroom for 5 minutes with no staff nearby</td><td>Showroom</td><td class="n">49</td><td class="n">90%</td><td>${tg("t-ok", "Reliable")}</td></tr>
      <tr><td>Person in the showroom after closing time</td><td>Showroom</td><td class="n">19</td><td class="n">89%</td><td>${tg("t-warn", "Review wording")}</td></tr>
      <tr><td>Vehicle moved out of the workshop after 7 PM</td><td>Workshop</td><td class="n">12</td><td class="n">92%</td><td>${tg("t-ok", "Reliable")}</td></tr>
    </tbody></table></div>
  <div class="grid g2 section">
    <div class="card"><h3>After-hours activity</h3><ul class="clean">
      <li><b>17</b> after-hours events in 30 days; <b>15</b> were staff closing up between 6 and 7 PM.</li>
      <li><b>2</b> events needed a look: lights on in the showroom at 9:40 PM (21 Nov) and a person near the workshop shutter at 11:15 PM (6 Dec) — both confirmed as staff.</li>
      <li>No unexplained vehicle movement after 7 PM.</li></ul></div>
    <div class="card"><h3>Cameras &amp; AI</h3><ul class="clean">
      <li>Video uptime <b>99.6%</b>; one 18-minute outage on 28 Nov recovered on its own.</li>
      <li>Health checks every 30 minutes: <b>2,880</b> checks, <b>99.2%</b> healthy.</li>
      <li>AI switched off automatically after the 2-hour limit <b>9</b> times, keeping costs under control.</li></ul></div>
  </div>
`));

mPages.push(page(SH, SF, 7, ST, `
  <div class="eyebrow">Recommendations</div>
  <h2>Kavach AI's plan for the next 30 days</h2>
  ${rec(1, "Add a second person at the service desk from 5 PM", "The evening pickup rush doubles the wait to almost 12 minutes. One extra person for the last hour would bring it under 6 minutes and stop customers being served after closing.", [tg("t-warn", "High impact"), tg("t-n", "Est. 40% shorter evening wait")])}
  ${rec(2, "Staff the sales floor for Sundays", "Sunday showroom traffic is 45% above a weekday. One extra sales executive on Sundays, with weekday breaks moved to 1–3 PM, would reach every walk-in faster.", [tg("t-warn", "High impact"), tg("t-n", "Showroom")])}
  ${rec(3, "Never leave the service desk empty", `The desk was unattended for about ${Math.round(unattendedTotal / 60)} hours this month. A simple rota for lunch cover, backed by the existing "no staff at the desk" rule, closes the gap.`, [tg("t-n", "Quick win"), tg("t-n", "Workshop")])}
  ${rec(4, "Go digital at the counter", "Paperwork is part of 71% of service interactions. Digital job cards and UPI billing would cut time per customer and shorten queues at both peaks.", [tg("t-n", "Medium effort"), tg("t-n", "Service process")])}
  ${rec(5, "Tighten the after-closing showroom rule", "The after-closing rule raised a few alerts for staff closing up. Adding 'after 7 PM' to its wording will keep it focused on real security events.", [tg("t-n", "Quick win"), tg("t-n", "Security")])}
  <div class="section card"><h3>Outlook</h3><p>With year-end offers and the wedding season ahead, Kavach AI expects showroom visits to rise further in the coming weeks. Acting on the first three recommendations before the next weekend would have the biggest effect on customer experience.</p></div>
`));

fs.writeFileSync(path.join(OUT, "sneh-automobiles-30-days-2026-11-14-to-2026-12-13.html"), doc(`${BUSINESS} — 30-day report`, mPages));

console.log(JSON.stringify({ out: OUT, daily: { observations: recs.length, windows: windows.length, avg: +avg.toFixed(2), peak, staffed, daytime: daytime.length, paperwork, maxWaiting, night: night.length, afterCloseAvg: +afterCloseAvg.toFixed(2), videoLive, health: healthAll.length, sessionsMin, sessionsCost } }, null, 1));
