// The report as a PDF (A4), drawn from the calculated figures and the checked words.
// Nothing here may mention cameras, AI or how the figures are made (decided 28 Dec 2026).
import path from "node:path";
import {
  Document, Font, G, Image, Line, Page, Path, Polyline, Rect, Circle, renderToBuffer, StyleSheet, Svg, Text, View,
} from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { BUSINESS } from "./business";
import { clock12, dayPlain, dayShort, duration, hourLabel, hourRange, one, percent, period } from "./format";
import type { AreaSummary, Average, DayRow, HourRow, ReportData } from "./summary";
import { targets } from "./targets";
import { ownWords, weekDays, type Words } from "./words";

const file = (...p: string[]) => path.join(process.cwd(), ...p);
Font.register({
  family: "Inter",
  fonts: [400, 500, 600].map((w) => ({ src: file("lib/report/fonts", `inter-latin-${w}-normal.ttf`), fontWeight: w })),
});
Font.register({ family: "Fraunces", src: file("lib/report/fonts/fraunces-latin-500-normal.ttf"), fontWeight: 500 });
Font.registerHyphenationCallback((w) => [w]);

// Same colours as src/styles/tokens.css (light); a PDF can't read CSS.
const C = {
  fg: "#101b33", muted: "#435069", subtle: "#5a6780", line: "#d7dee9", strong: "#b0bccf", sunken: "#e3e8f1",
  accent: "#1f4b99", accentText: "#1d4690", soft: "#e8ecf5", pale: "#b0bccf",
  ok: "#17693f", okSoft: "#e8f0ec", warn: "#855400", warnSoft: "#fdefd6", bad: "#b3302f", badSoft: "#f8ebeb",
};
const HEAD = { fontFamily: "Fraunces", fontWeight: 500 as const, color: C.fg };

const st = StyleSheet.create({
  page: { paddingTop: 88, paddingBottom: 62, paddingHorizontal: 45, fontFamily: "Inter", fontSize: 9, color: C.muted, lineHeight: 1.5 },
  top: { position: "absolute", top: 45, left: 45, right: 45, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 9, borderBottom: `0.75 solid ${C.line}`, color: C.subtle },
  foot: { position: "absolute", bottom: 28, left: 45, right: 45, flexDirection: "row", justifyContent: "space-between", paddingTop: 6, borderTop: `0.75 solid ${C.line}`, color: C.subtle },
  eyebrow: { fontWeight: 600, letterSpacing: 0.7, color: C.accentText, textTransform: "uppercase" },
  h2: { ...HEAD, fontSize: 18, lineHeight: 1.2, marginTop: 5, marginBottom: 8 },
  h3: { ...HEAD, fontSize: 12, lineHeight: 1.25, marginBottom: 5 },
  lead: { fontSize: 10.5, marginBottom: 12, maxWidth: 488 },
  card: { flex: 1, border: `0.75 solid ${C.line}`, borderRadius: 6, paddingVertical: 9, paddingHorizontal: 12 },
  row: { flexDirection: "row", gap: 9 },
  insight: { borderLeft: `2.25 solid ${C.accent}`, backgroundColor: C.soft, borderTopRightRadius: 6, borderBottomRightRadius: 6, paddingVertical: 8, paddingHorizontal: 12, marginTop: 9, color: C.fg },
  bold: { fontWeight: 600, color: C.fg },
  note: { marginTop: 6, color: C.subtle },
});

// ---------- pieces ----------

const Gap = ({ h = 14 }: { h?: number }) => <View style={{ height: h }} />;
const Insight = ({ label, children }: { label?: string; children: ReactNode }) => (
  <View style={st.insight} wrap={false}>
    <Text>
      {label && <Text style={st.bold}>{label} </Text>}
      {children}
    </Text>
  </View>
);
const Kpi = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <View style={st.card}>
    <Text style={{ color: C.subtle }}>{label}</Text>
    <Text style={{ ...HEAD, fontSize: value.length > 10 ? 14 : 18, lineHeight: 1.2, marginTop: 3 }}>{value}</Text>
    {hint && <Text style={{ color: C.subtle, marginTop: 3 }}>{hint}</Text>}
  </View>
);
function Kpis({ items }: { items: { label: string; value: string; hint?: string }[] }) {
  const rows = items.length > 4 ? [items.slice(0, 4), items.slice(4)] : [items];
  return (
    <View style={{ gap: 9 }}>
      {rows.map((r, n) => (
        <View key={n} style={st.row} wrap={false}>
          {r.map((k) => <Kpi key={k.label} {...k} />)}
        </View>
      ))}
    </View>
  );
}
const Bullets = ({ items }: { items: string[] }) => (
  <View style={{ gap: 4 }}>
    {items.map((x, n) => (
      <View key={n} style={{ flexDirection: "row", gap: 7 }}>
        <View style={{ width: 4.5, height: 4.5, borderRadius: 3, backgroundColor: C.accent, marginTop: 4.5 }} />
        <Text style={{ flex: 1 }}>{x}</Text>
      </View>
    ))}
  </View>
);
const Pair = ({ a, b }: { a: { title: string; body: string[] | string }; b: { title: string; body: string[] | string } }) => (
  <View style={{ ...st.row, marginTop: 12 }} wrap={false}>
    {[a, b].map((x) => (
      <View key={x.title} style={st.card}>
        <Text style={st.h3}>{x.title}</Text>
        {typeof x.body === "string" ? <Text>{x.body}</Text> : <Bullets items={x.body} />}
      </View>
    ))}
  </View>
);
const TAGS = { n: [C.sunken, C.muted], ok: [C.okSoft, C.ok], warn: [C.warnSoft, C.warn], bad: [C.badSoft, C.bad] } as const;
const Tag = ({ kind = "n", children }: { kind?: keyof typeof TAGS; children: string }) => (
  <View style={{ alignSelf: "flex-start", backgroundColor: TAGS[kind][0], borderRadius: 8, paddingHorizontal: 6, paddingVertical: 0.5 }}>
    <Text style={{ color: TAGS[kind][1], fontWeight: 500 }}>{children}</Text>
  </View>
);

type Col = { title: string; w?: number; right?: boolean };
function Table({ cols, rows }: { cols: Col[]; rows: ReactNode[][] }) {
  const cell = (c: Col) => ({ flex: c.w ?? 1, paddingVertical: 5, paddingHorizontal: 6 });
  return (
    <View>
      <View style={{ flexDirection: "row", borderBottom: `0.75 solid ${C.strong}` }} wrap={false}>
        {cols.map((c, n) => (
          <Text key={n} style={{ ...cell(c), textAlign: c.right ? "right" : "left", fontWeight: 500, color: C.subtle }}>{c.title}</Text>
        ))}
      </View>
      {rows.map((r, n) => (
        <View key={n} style={{ flexDirection: "row", borderBottom: `0.75 solid ${C.line}` }} wrap={false}>
          {r.map((x, i) => (
            <View key={i} style={cell(cols[i])}>
              {typeof x === "string" ? <Text style={{ textAlign: cols[i].right ? "right" : "left" }}>{x}</Text> : x}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
const B = ({ children, right }: { children: string; right?: boolean }) => (
  <Text style={{ ...st.bold, textAlign: right ? "right" : "left" }}>{children}</Text>
);

// ---------- charts ----------

const W = 480;
const PAD = { l: 28, t: 14, b: 18 };
function scale(max: number) {
  const step = [0.5, 1, 2, 5, 10, 15, 20, 25, 50].find((x) => max / x <= 5) ?? 100;
  const top = Math.max(step, Math.ceil(max / step) * step);
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}
function Frame({ h, max, unit = "", labels, children }: { h: number; max: number; unit?: string; labels: string[]; children: (y: (v: number) => number, x: (i: number) => number, w: number) => ReactNode }) {
  const { top, ticks } = scale(max);
  const y = (v: number) => PAD.t + (h - PAD.t - PAD.b) * (1 - v / top);
  const w = (W - PAD.l) / labels.length;
  const x = (i: number) => PAD.l + w * (i + 0.5);
  const small = { fontFamily: "Inter", fontSize: 7.5 };
  return (
    <Svg viewBox={`0 0 ${W} ${h}`} style={{ width: "100%", height: h }}>
      {ticks.map((v) => (
        <G key={v}>
          <Line x1={PAD.l} x2={W} y1={y(v)} y2={y(v)} stroke={C.line} strokeWidth={0.75} />
          <Text x={PAD.l - 5} y={y(v) + 2.5} textAnchor="end" fill={C.subtle} style={small}>{`${v}${unit}`}</Text>
        </G>
      ))}
      {labels.map((l, i) => (
        <Text key={l} x={x(i)} y={h - 4} textAnchor="middle" fill={C.subtle} style={small}>{l}</Text>
      ))}
      {children(y, x, w)}
    </Svg>
  );
}
type Series = { name: string; color: string; values: (number | null)[] };
const bar = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(2, h, w / 2);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
};
function Bars({ labels, series, unit, digits = 0, h = 150, colour }: { labels: string[]; series: Series[]; unit?: string; digits?: number; h?: number; colour?: (i: number) => string }) {
  const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  return (
    <Frame h={h} max={max} unit={unit} labels={labels}>
      {(y, x, w) => {
        const all = w * (series.length > 1 ? 0.72 : 0.64);
        const each = (all - (series.length - 1) * 1.5) / series.length;
        return series.map((s, n) =>
          s.values.map((v, i) => {
            const left = x(i) - all / 2 + n * (each + 1.5);
            if (v === null) return n === 0 ? <Text key={`${n}-${i}`} x={x(i)} y={y(0) - 4} textAnchor="middle" fill={C.subtle} style={{ fontFamily: "Inter", fontSize: 7.5 }}>–</Text> : null;
            const top = y(v);
            return (
              <G key={`${n}-${i}`}>
                {y(0) - top > 0.3 && <Path d={bar(left, top, each, y(0) - top)} fill={colour ? colour(i) : s.color} />}
                {v >= (digits ? 0.05 : 0.5) && (
                  <Text x={left + each / 2} y={top - 3} textAnchor="middle" fill={C.muted} style={{ fontFamily: "Inter", fontSize: 7.5 }}>{v.toFixed(digits)}</Text>
                )}
              </G>
            );
          })
        );
      }}
    </Frame>
  );
}
function Lines({ labels, series, h = 150 }: { labels: string[]; series: Series[]; h?: number }) {
  const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0)));
  return (
    <Frame h={h} max={max} labels={labels}>
      {(y, x) =>
        series.map((s) => {
          const runs: number[][] = [];
          s.values.forEach((v, i) => {
            if (v === null) return;
            if (i && s.values[i - 1] !== null && runs.length) runs.at(-1)!.push(i);
            else runs.push([i]);
          });
          return (
            <G key={s.name}>
              {runs.map((r, n) => <Polyline key={n} points={r.map((i) => `${x(i)},${y(s.values[i]!)}`).join(" ")} stroke={s.color} strokeWidth={1.5} fill="none" />)}
              {s.values.map((v, i) => (v === null ? null : <Circle key={i} cx={x(i)} cy={y(v)} r={2.4} fill={s.color} />))}
            </G>
          );
        })
      }
    </Frame>
  );
}
const Legend = ({ items }: { items: { name: string; color: string }[] }) => (
  <View style={{ flexDirection: "row", gap: 12, marginTop: 5 }}>
    {items.map((i) => (
      <View key={i.name} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
        <Svg width={6} height={6}><Rect width={6} height={6} rx={1.5} fill={i.color} /></Svg>
        <Text style={{ color: C.subtle }}>{i.name}</Text>
      </View>
    ))}
  </View>
);
const ChartCard = ({ title, legend, children }: { title: string; legend?: { name: string; color: string }[]; children: ReactNode }) => (
  <View style={{ ...st.card, flex: undefined }} wrap={false}>
    <Text style={st.h3}>{title}</Text>
    {children}
    {legend && <Legend items={legend} />}
  </View>
);

// ---------- pages ----------

const at = (a: Average) => (a ? clock12(a.at) : "–");
const levelTag = { Quiet: "n", Steady: "ok", Busy: "warn", "Very busy": "bad" } as const;
const withFigures = (a: AreaSummary) => a.days.filter((d) => d.state === "full" || d.state === "part");
const Sheet = ({ bar, children }: { bar: string; children: ReactNode }) => (
  <Page size="A4" style={st.page}>
    <View style={st.top} fixed>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt */}
      <Image src={file("public/kairos-logo-dark.png")} style={{ height: 9 }} />
      <Text>{bar}</Text>
    </View>
    {children}
    <View style={st.foot} fixed>
      <Text>{`${BUSINESS.name}. Prepared by Kairos`}</Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  </Page>
);
const Head = ({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) => (
  <View>
    <Text style={st.eyebrow}>{eyebrow}</Text>
    <Text style={st.h2}>{title}</Text>
    {lead && <Text style={st.lead}>{lead}</Text>}
  </View>
);
const DAY_COLOURS = [C.pale, C.accent];

/** Keeps "5:45 PM" and "12 min" on one line. */
const keep = <T,>(x: T): T =>
  (typeof x === "string"
    ? x.replace(/(\d) (AM|PM|min|h)\b/g, "$1\u00a0$2")
    : Array.isArray(x)
      ? x.map(keep)
      : x && typeof x === "object"
        ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, keep(v)]))
        : x) as T;

export function ReportDocument({ d, w: raw }: { d: ReportData; w: Words }) {
  const w = keep(raw);
  const ours = keep(ownWords(d));
  const day = d.kind === "daily";
  const label = day ? "Daily business report" : `${d.days}-day business report`;
  const dates = period(d.from, d.to);
  const labels = d.areas[0].hours.map((h) => hourLabel(h.hour));
  const aDay = day ? "" : " a day";

  const bar = `${label}, ${dates}`;
  const over = (a: Average) => (day ? undefined : a ? (a.days === 1 ? "from one day" : `average of ${a.days} days`) : undefined);

  const hoursHint = (a: AreaSummary) =>
    a.perDay.complete ? (day ? "9 AM – 7 PM" : "a day, 9 AM – 7 PM") : day ? "in the hours with figures" : "a day, in the hours with figures";
  const summaryKpis = (a: AreaSummary) => {
    const desk = a.area.kind === "desk";
    const t = a.times;
    const small = d.areas.length > 1;
    const all = [
      ...(t.lightsOn && !small ? [{ label: "Lights on", value: at(t.lightsOn), hint: over(t.lightsOn) ?? "premises open" }] : []),
      ...(t.first ? [{ label: desk ? "First customer" : "First person seen", value: at(t.first), hint: over(t.first) ?? (desk ? "at the desk" : "on the floor") }] : []),
      ...(t.last && !small ? [{ label: desk ? "Last customer" : "Last person seen", value: at(t.last), hint: over(t.last) ?? (desk ? "at the desk" : "on the floor") }] : []),
      ...(t.lightsOff && !small ? [{ label: "Lights off", value: at(t.lightsOff), hint: over(t.lightsOff) ?? "premises closed" }] : []),
      ...(desk ? [{ label: "Customer present", value: percent(a.customer), hint: "of the time, 9 AM – 7 PM" }] : [{ label: "People in view", value: one(a.people), hint: "on average, staff included" }]),
      ...(a.busiest ? [{ label: "Busiest hour", value: hourRange(a.busiest.hour), hint: `${one(a.busiest.people!)} people in view on average` }] : []),
      ...(desk ? [{ label: "Desk empty", value: duration(a.perDay.empty), hint: hoursHint(a) }] : []),
      ...(a.peak && (!desk || !small) ? [{ label: "Most people at once", value: String(a.peak.people), hint: day ? `at ${clock12(a.peak.at)}` : `${dayPlain(a.peak.day)}, ${clock12(a.peak.at)}` }] : []),
      ...(!small || !desk ? [{ label: desk ? "3+ customers" : "10+ people", value: duration(a.perDay.crowd), hint: `at the same time, ${hoursHint(a)}` }] : []),
    ];
    return all.slice(0, small ? 4 : 8);
  };

  const compared = d.areas.filter((a) => a.before || withFigures(a).length > 1);

  return (
    <Document title={`${BUSINESS.name}: ${label.toLowerCase()}, ${dates}`} author="Kairos" creator="Kairos" producer="Kairos">
      {/* Cover */}
      <Page size="A4" style={{ padding: "68 57", fontFamily: "Inter", fontSize: 10.5, color: C.fg, justifyContent: "space-between" }}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt */}
        <Image src={file("public/kairos-logo-dark.png")} style={{ height: 15, width: 138 }} />
        <View>
          <Text style={{ ...st.eyebrow, fontSize: 9 }}>{label}</Text>
          <Text style={{ ...HEAD, fontSize: 36, lineHeight: 1.15, marginTop: 12 }}>{w.title}</Text>
          <Text style={{ ...HEAD, fontSize: 24, color: C.accentText, marginTop: 6, lineHeight: 1.2 }}>{BUSINESS.name}</Text>
          <View style={{ height: 0.75, backgroundColor: C.strong, marginVertical: 24 }} />
          {[
            ["Business", `${BUSINESS.name}, ${BUSINESS.line}`],
            ["Period", day ? dates : `${dates} (${d.days} ${d.days === 1 ? "day" : "days"})`],
            [d.areas.length > 1 ? "Areas" : "Area", d.areas.map((a) => a.area.name).join(", ")],
            ["Prepared by", "Kairos"],
          ].map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", marginBottom: 7 }}>
              <Text style={{ width: 125, color: C.subtle }}>{k}</Text>
              <Text style={{ flex: 1 }}>{v}</Text>
            </View>
          ))}
        </View>
        <View style={{ fontSize: 9, color: C.subtle, lineHeight: 1.5 }}>
          {d.notes.map((n) => <Text key={n}>{n}</Text>)}
        </View>
      </Page>

      {/* Summary */}
      <Sheet bar={bar}>
        <Head eyebrow="Summary" title={w.summaryTitle} lead={w.summaryLead} />
        {d.areas.map((a) => (
          <View key={a.area.path} style={{ marginBottom: 12 }}>
            {d.areas.length > 1 && <Text style={st.h3}>{a.area.name}</Text>}
            <Kpis items={summaryKpis(a)} />
          </View>
        ))}
        <Text style={{ ...st.h3, marginTop: 4, marginBottom: 0 }}>Key findings</Text>
        {w.findings.map((f) => <Insight key={f.title} label={`${f.title}.`}>{f.text}</Insight>)}
      </Sheet>

      {/* Each area */}
      {d.areas.map((a, n) => {
        const x = w.areas[n];
        const desk = a.area.kind === "desk";
        const name = a.area.name;
        const ds = withFigures(a);
        const recent = ds.slice(-3);
        const hourTable = a.hours.map((h: HourRow) => [
          hourRange(h.hour),
          h.people === null ? "–" : one(h.people),
          ...(desk ? [h.people === null ? "–" : percent(h.customer)] : []),
          h.people === null ? "–" : percent(h.crowd),
          h.level ? <Tag key="l" kind={levelTag[h.level]}>{h.level}</Tag> : <Text key="l">No figures</Text>,
        ]);
        const events: [string, keyof AreaSummary["times"]][] = [
          ["Lights on (premises open)", "lightsOn"],
          [desk ? "First customer" : "First person on the floor", "first"],
          ...(desk ? ([["Desk steadily staffed", "steady"]] as [string, "steady"][]) : []),
          [desk ? "Last customer" : "Last person on the floor", "last"],
          ["Lights off (premises closed)", "lightsOff"],
        ];
        const timeOf = (r: DayRow, k: keyof AreaSummary["times"]) => (r[k] === null ? "–" : clock12(r[k]));
        const crowdName = desk ? "3+ customers" : "10+ people";
        const crowdTop = Math.max(...a.hours.map((h) => h.crowd));
        const few = ds.length === 2;
        return [
          <Sheet bar={bar} key={`${n}-open`}>
            <Head eyebrow={`${name}: opening and closing`} title="When the day really starts and ends" />
            <Table
              cols={[
                { title: "Event", w: 2 },
                ...recent.map((r) => ({ title: dayShort(r.day), right: true })),
                ...(ds.length > 1 ? [{ title: "Average", right: true }] : []),
              ]}
              rows={events.map(([title, k]) => [
                title,
                ...recent.map((r) => timeOf(r, k)),
                ...(ds.length > 1 ? [<B key="a" right>{at(a.times[k])}</B>] : []),
              ])}
            />
            <Text style={st.note}>
              {`${ds.length > recent.length ? `The last ${recent.length} days are shown; the average covers all ${ds.length} days with figures. ` : ""}${
                events.some(([, k]) => recent.some((r) => r[k] === null)) ? "A dash means there is no figure. " : ""
              }Times are close to the minute.`}
            </Text>
            <Pair a={{ title: "Morning", body: x.morning }} b={{ title: "Evening", body: x.evening }} />
            <Insight label="What this means:">{ours[n].hoursMean}</Insight>
          </Sheet>,

          <Sheet bar={bar} key={`${n}-busy`}>
            <Head eyebrow={`${name}: time of day`} title={`When the ${a.area.short} is busiest`} lead={x.busyLead} />
            <ChartCard
              title={ds.length > 2 ? `People in view each hour, average of ${ds.length} days` : "People in view each hour"}
              legend={few ? ds.map((r, i) => ({ name: dayShort(r.day), color: DAY_COLOURS[i] })) : undefined}
            >
              {few ? (
                <Lines labels={labels} series={ds.map((r, i) => ({ name: dayShort(r.day), color: DAY_COLOURS[i], values: r.hours }))} />
              ) : (
                <Bars labels={labels} digits={1} series={[{ name: "People", color: C.accent, values: a.hours.map((h) => h.people) }]} />
              )}
            </ChartCard>
            <Gap h={8} />
            <Table
              cols={[
                { title: "Hour", w: 1.3 },
                { title: "People in view (avg)", right: true, w: 1.3 },
                ...(desk ? [{ title: "Customer present", right: true, w: 1.2 }] : []),
                { title: crowdName, right: true },
                { title: "Level" },
              ]}
              rows={hourTable}
            />
            <Text style={st.note}>
              {desk
                ? "“Customer present” and “3+ customers” are shares of the hour. Very busy: a customer present 80% of the hour or more. Busy: 65% or more."
                : "Staff are included. “10+ people” is the share of the hour. Very busy: close to the fullest hour. Busy: at least 70% of it."}
            </Text>
            <Insight label="The shape of the day:">{x.busyMean}</Insight>
          </Sheet>,

          <Sheet bar={bar} key={`${n}-focus`}>
            <Head eyebrow={desk ? `${name}: service desk` : `${name}: the floor`} title={desk ? "How often customers are at the desk" : "How full the floor gets"} />
            <Kpis
              items={
                desk
                  ? [
                      { label: "Customer present", value: percent(a.customer), hint: "of the time, 9 AM – 7 PM" },
                      { label: "Average customers", value: one(a.customers), hint: "at the desk at any time" },
                      { label: "Papers in use", value: percent(a.papers), hint: "of the time" },
                    ]
                  : [
                      { label: "People in view", value: one(a.people), hint: "on average, staff included" },
                      { label: "10 or more at once", value: duration(a.perDay.crowd), hint: hoursHint(a) },
                      { label: "Someone at a bike", value: duration(a.perDay.bikes), hint: `or more${aDay}: touching, sitting on or checking one` },
                    ]
              }
            />
            <Gap h={12} />
            <ChartCard
              title={desk ? "Three or more customers at once, share of each hour" : "Ten or more people at once, share of each hour"}
              legend={crowdTop > 0 ? [{ name: "Fullest hours", color: C.accent }, { name: "Other hours", color: C.pale }] : undefined}
            >
              <Bars
                labels={labels}
                unit="%"
                h={desk ? 150 : 118}
                series={[{ name: "Share", color: C.accent, values: a.hours.map((h) => (h.people === null ? null : h.crowd * 100)) }]}
                colour={(i) => (a.hours[i].crowd >= crowdTop * 0.75 ? C.accent : C.pale)}
              />
            </ChartCard>
            <Pair
              a={{ title: "At the fullest times", body: x.crowd }}
              b={{ title: desk ? "Papers at the counter" : "Around the bikes", body: x.second }}
            />
            <Insight label="Opportunity:">{x.focusMean}</Insight>
            {!desk && (
              <>
                <Pair a={{ title: "Good news", body: ours[n].goodNews }} b={{ title: "The risk", body: x.risk }} />
                <Insight label="Simple fix:">{x.fix}</Insight>
              </>
            )}
          </Sheet>,

          desk && (
            <Sheet bar={bar} key={`${n}-empty`}>
              <Head
                eyebrow={`${name}: desk cover`}
                title="When the desk was left empty"
                lead={`Minutes in each hour with nobody at the desk${ds.length > 2 ? `, average of ${ds.length} days` : ""}.`}
              />
              <ChartCard title="Minutes with nobody at the desk" legend={few ? ds.map((r, i) => ({ name: dayShort(r.day), color: DAY_COLOURS[i] })) : undefined}>
                <Bars
                  labels={labels}
                  series={
                    few
                      ? ds.map((r, i) => ({ name: dayShort(r.day), color: DAY_COLOURS[i], values: r.emptyHours.map((v, k) => (r.hours[k] === null ? null : v)) }))
                      : [{ name: "Minutes", color: C.accent, values: a.hours.map((h) => (h.people === null ? null : h.empty)) }]
                  }
                />
              </ChartCard>
              {a.gaps.length > 0 && (
                <View style={{ marginTop: 14 }}>
                  <Text style={st.h3}>The longest gaps</Text>
                  <Table
                    cols={[{ title: "Day" }, { title: "From" }, { title: "To" }, { title: "Length", right: true }]}
                    rows={a.gaps.map((g) => [dayShort(g.day), clock12(g.from), clock12(g.to), <B key="l" right>{duration(g.to - g.from)}</B>])}
                  />
                </View>
              )}
              <Pair a={{ title: "Good news", body: ours[n].goodNews }} b={{ title: "The risk", body: x.risk }} />
              <Insight label="Simple fix:">{x.fix}</Insight>
            </Sheet>
          ),
        ];
      })}

      {/* Day by day */}
      {compared.length > 0 && (
        <Sheet bar={bar}>
          <Head eyebrow={day ? "Compared with earlier days" : "Day by day"} title={day ? "How this day compares" : "How the days compare"} />
          {compared.map((a) => {
            const desk = a.area.kind === "desk";
            const b = a.before;
            return (
              <View key={a.area.path} style={{ marginBottom: 14 }}>
                <Text style={st.h3}>{a.area.name}</Text>
                {b ? (
                  <Table
                    cols={[{ title: `Same ${b.hours} hours of the day`, w: 2 }, { title: dayShort(d.to), right: true }, { title: b.days === 1 ? "Day before" : `Average, ${b.days} days before`, right: true, w: 1.4 }]}
                    rows={[
                      ["People in view (average)", one(b.now.people), one(b.then.people)],
                      ...(desk ? [["Customer present", percent(b.now.customer), percent(b.then.customer)]] : []),
                      [desk ? "3 or more customers" : "10 or more people", duration(b.now.crowd), duration(b.then.crowd)],
                      ...(desk ? [["Desk empty", duration(b.now.empty), duration(b.then.empty)]] : []),
                    ]}
                  />
                ) : (
                  <Table
                    cols={[
                      { title: "Day", w: 1.3 },
                      { title: "Hours covered", right: true, w: 1.2 },
                      { title: "People (avg)", right: true, w: 1.1 },
                      { title: "Most at once", right: true, w: 1.1 },
                      ...(desk ? [{ title: "Customer present", right: true, w: 1.4 }] : []),
                      { title: desk ? "3+ customers" : "10+ people", right: true, w: 1.2 },
                      { title: desk ? "Desk empty" : "At a bike", right: true, w: 1.1 },
                    ]}
                    rows={a.days
                      .filter((r) => r.state !== "none")
                      .map((r) =>
                        r.state === "closed"
                          ? [dayShort(r.day), "Closed", "–", "–", ...(desk ? ["–"] : []), "–", "–"]
                          : [
                              dayShort(r.day),
                              r.state === "full" ? "All 10" : `${one(r.hoursKnown)} of 10`,
                              one(r.people),
                              String(r.peak),
                              ...(desk ? [percent(r.customer)] : []),
                              duration(r.crowdMin),
                              duration(desk ? r.emptyMin : r.bikesMin),
                            ]
                      )}
                  />
                )}
              </View>
            );
          })}
          {d.areas.filter((a) => a.weekdays.length).map((a) => (
            <View key={a.area.path} style={{ marginBottom: 14 }}>
              <Text style={st.h3}>{`${a.area.name}: days of the week`}</Text>
              <Table
                cols={[{ title: "Day" }, { title: "Complete days", right: true }, { title: "People in view (avg)", right: true }, ...(a.area.kind === "desk" ? [{ title: "Customer present", right: true }] : [])]}
                rows={a.weekdays.map((k) => [k.name, String(k.days), one(k.people), ...(a.area.kind === "desk" ? [percent(k.customer)] : [])])}
              />
            </View>
          ))}
          {!day && <Text style={{ ...st.note, marginTop: -6 }}>Working hours, 9 AM to 7 PM. Minutes on a day that is only partly covered are not the full total for that day.</Text>}
          {w.same.length > 0 && <Pair a={{ title: "What stayed the same", body: w.same }} b={{ title: "What changed", body: w.changed }} />}
        </Sheet>
      )}

      {/* After hours and alerts */}
      <Sheet bar={bar}>
        <Head eyebrow="Security" title="After hours and alerts" />
        <Kpis
          items={[
            { label: "Seen after hours", value: String(d.areas.reduce((n, a) => n + a.night.people.length, 0)), hint: "times someone was there with the lights off" },
            { label: "Alerts", value: String(d.alertCount), hint: day ? "on this day" : "in this period" },
            { label: "Alerts checked", value: String(d.alerts.reduce((n, a) => n + a.correct + a.wrong, 0)), hint: `of ${d.alertCount}` },
          ]}
        />
        <Gap />
        <Text style={st.h3}>After hours</Text>
        <Bullets
          items={d.areas.map((a) => {
            const p = a.night.people;
            if (!a.night.minutes) return `There are no after-hours figures for the ${a.area.short}.`;
            if (!p.length) return `Nobody was seen in the ${a.area.short} while the lights were off (${duration(a.night.minutes)} covered).`;
            return `Someone was seen in the ${a.area.short} with the lights off: ${p.slice(0, 5).map((x) => `${dayPlain(x.day)} at ${clock12(x.from)}`).join(", ")}${p.length > 5 ? ` and ${p.length - 5} more times` : ""}.`;
          })}
        />
        <Gap />
        <Text style={st.h3}>Alerts</Text>
        {d.alerts.length ? (
          <>
            <Table
              cols={[{ title: "Alert", w: 3.2 }, { title: "Area", w: 1.5 }, { title: "Times", right: true, w: 0.8 }, { title: "Correct", right: true, w: 0.9 }, { title: "False", right: true, w: 0.8 }, { title: "Not checked", right: true, w: 1.2 }]}
              rows={d.alerts.map((a) => [a.rule, a.area, <B key="c" right>{String(a.count)}</B>, String(a.correct), String(a.wrong), String(a.count - a.correct - a.wrong)])}
            />
            <Text style={st.note}>Alerts that are not checked yet can include false ones. Mark each one as correct or false in Smart Alerts.</Text>
          </>
        ) : (
          <Text>{`No alerts were raised ${day ? "on this day" : "in this period"}.`}</Text>
        )}
        <View style={{ marginTop: 14 }} wrap={false}>
          <Text style={st.h3}>Alerts worth having</Text>
          <Table
            cols={[{ title: "Alert me when", w: 2.4 }, { title: "Area", w: 1.2 }, { title: "Why", w: 1.9 }]}
            rows={d.areas.flatMap((a) =>
              a.area.kind === "desk"
                ? [
                    ["A customer is at the counter and nobody is at the desk", a.area.name, "Catches gaps as they happen"],
                    ["More than three customers are at the counter", a.area.name, "Tells you when to send a second person"],
                  ]
                : [
                    ["A person is in the showroom while the lights are off", a.area.name, "After-hours security"],
                    ["A person is sitting on a motorcycle", a.area.name, "Shows interest worth following up"],
                  ]
            )}
          />
        </View>
        <Insight label="Privacy:">this report counts people and activity only. It does not identify anyone.</Insight>
      </Sheet>

      {/* Plan */}
      <Sheet bar={bar}>
        <Head eyebrow="Plan for the coming week" title="Five changes to make" />
        <Steps items={w.plan} />
      </Sheet>
      <Sheet bar={bar}>
        <Head eyebrow="Plan for the coming week" title="Day by day, with targets" />
        <Text style={st.h3}>What to do each day</Text>
        <Table cols={[{ title: "Day" }, { title: "What to do", w: 4 }]} rows={weekDays(d).map((x, i) => [<B key="d">{x}</B>, w.week[i] ?? ""])} />
        <Gap />
        <Text style={st.h3}>Targets</Text>
        <Table
          cols={[{ title: "Measure", w: 2.4 }, { title: day ? dayPlain(d.to) : "This period", right: true }, { title: "Target", right: true }]}
          rows={targets(d)}
        />
        <Text style={st.note}>Targets are suggestions to work towards, not forecasts.</Text>
      </Sheet>
      <Sheet bar={bar}>
        <Head eyebrow="Overall improvement" title="The next one to three months" />
        <Steps items={w.longer} />
        <View style={{ ...st.card, flex: undefined, marginTop: 14 }} wrap={false}>
          <Text style={st.h3}>Outlook</Text>
          <Text>{w.outlook}</Text>
        </View>
        <View style={{ marginTop: 12, color: C.subtle }}>
          <Text style={{ fontWeight: 600 }}>Please note</Text>
          {d.notes.map((n) => <Text key={n}>{n}</Text>)}
        </View>
      </Sheet>
    </Document>
  );
}

const Steps = ({ items }: { items: Words["plan"] }) => (
  <View>
    {items.map((x, n) => (
      <View key={n} style={{ flexDirection: "row", gap: 9, paddingVertical: 9, borderBottom: `0.75 solid ${C.line}` }} wrap={false}>
        <Text style={{ ...HEAD, fontSize: 12, color: C.accentText, width: 18 }}>{n + 1}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ ...st.h3, marginBottom: 2 }}>{x.title}</Text>
          <Text style={{ marginBottom: 5 }}>{x.text}</Text>
          <Tag kind={n === 0 ? "warn" : "n"}>{x.tag}</Tag>
        </View>
      </View>
    ))}
  </View>
);

export const renderReport = (d: ReportData, w: Words) => renderToBuffer(<ReportDocument d={d} w={w} />);
