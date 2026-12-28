// Excel and CSV files as text for the chat. All adding up happens here: the AI only repeats these totals,
// because it makes mistakes when it adds up long lists itself. Server-side only.
import * as XLSX from "xlsx";

type Cell = string | number;
const MAX_SHEETS = 10;
const MAX_ROWS = 20_000;

/** Numbers as people type them: "1,20,000", "₹ 450.50", "Rs. 300/-". Not dates, codes or phone numbers. */
export function toNumber(v: Cell): number | null {
  if (typeof v === "number") return v;
  const t = v.replace(/^(?:₹|rs\.?|inr)\s*/i, "").replace(/\/-$/, "").trim();
  return /^-?(?:\d+|\d{1,3}(?:,\d{2,3})+)(?:\.\d+)?$/.test(t) ? Number(t.replaceAll(",", "")) : null;
}

const DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:\s.*)?$/;
const ISO = /^\d{4}-\d{2}-\d{2}/;

/** Typed dates are day first (India), unless the column proves month first (12/27/2026). */
function fixDates(rows: Cell[][], columns: number) {
  for (let c = 0; c < columns; c++) {
    const found = rows.map((r) => (typeof r[c] === "string" ? (r[c] as string).match(DATE) : null));
    const monthFirst = found.some((m) => m && Number(m[2]) > 12) && !found.some((m) => m && Number(m[1]) > 12);
    found.forEach((m, i) => {
      if (!m) return;
      const [d, mo] = monthFirst ? [m[2], m[1]] : [m[1], m[2]];
      if (Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > 31) return;
      rows[i][c] = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
    });
  }
}

function cells(sheet: XLSX.WorkSheet): Cell[][] {
  if (!sheet["!ref"]) return [];
  const { s, e } = XLSX.utils.decode_range(sheet["!ref"]);
  const rows: Cell[][] = [];
  for (let r = s.r; r <= Math.min(e.r, s.r + MAX_ROWS); r++) {
    const row: Cell[] = [];
    for (let c = s.c; c <= Math.min(e.c, s.c + 60); c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      if (!cell || cell.v === undefined || cell.t === "e" || cell.t === "z") row.push("");
      else if (cell.t === "n" && cell.z && XLSX.SSF.is_date(String(cell.z))) row.push(XLSX.SSF.format("yyyy-mm-dd", cell.v));
      else if (cell.t === "n") row.push(Math.round(Number(cell.v) * 100) / 100);
      else row.push(String(cell.v).replace(/\s+/g, " ").trim());
    }
    if (row.some((v) => v !== "")) rows.push(row);
  }
  const width = Math.max(0, ...rows.map((r) => r.findLastIndex((v) => v !== "") + 1));
  return rows.map((r) => r.slice(0, width));
}

const TOTAL_ROW = /^(?:grand |sub[- ]?)?totals?\b|^कुल/i;
/** Numbers that say which one, not how many. */
const CODE = /\b(?:no|nos|number|id|code|phone|mobile|contact|invoice|bill no|sr|s\.? ?no|serial|chassis|engine|frame|reg\w*|pin|gst\w*|hsn|year)\b\.?$|^#$/i;
const RATE = /%|\bpercent|\brate\b|\bprice\b|\baverage\b|\bavg\b/i;

const plain = (n: number) => String(Math.round(n * 100) / 100);

/** One sheet: its totals, totals per day / month / name, then its rows. */
function sheetText(name: string, all: Cell[][]): string {
  const width = Math.max(...all.map((r) => r.length));
  // The heading row: the first one that is words nearly all the way (a title above it fills one or two cells).
  const headAt = all.slice(0, 15).findIndex((r) => {
    const filled = r.filter((v) => v !== "");
    return filled.length >= Math.max(2, width * 0.6) && filled.every((v) => toNumber(v) === null && !ISO.test(String(v)) && !DATE.test(String(v)));
  });
  const heads = Array.from({ length: width }, (_, i) => String((headAt >= 0 && all[headAt][i]) || `column ${i + 1}`));
  const body = all.slice(headAt + 1).map((r) => [...r]);
  fixDates(body, width);
  const rows = body.filter((r) => !r.some((v) => typeof v === "string" && TOTAL_ROW.test(v)));

  const col = heads.map((h, i) => {
    const filled = rows.map((r) => r[i]).filter((v) => v !== "" && v !== undefined);
    const nums = filled.filter((v) => toNumber(v) !== null).length;
    const dates = filled.filter((v) => ISO.test(String(v))).length;
    const distinct = new Set(filled.map((v) => String(v).toLowerCase())).size;
    const number = filled.length > 0 && nums / filled.length >= 0.8 && !CODE.test(h);
    return { h, i, number, date: filled.length > 0 && dates / filled.length >= 0.8, distinct, filled: filled.length };
  });
  const sums = col.filter((c) => c.number && !RATE.test(c.h)).slice(0, 6);
  const sum = (part: Cell[][], i: number) => part.reduce((t, r) => t + (toNumber(r[i] ?? "") ?? 0), 0);

  const out = [`Sheet "${name}": ${rows.length} rows. Columns: ${heads.join(" | ")}`];
  if (rows.length > 1) {
    for (const c of sums) out.push(`Total of "${c.h}": ${plain(sum(rows, c.i))}`);
    const by = (what: string, keyOf: (r: Cell[]) => string) => {
      const groups = new Map<string, Cell[][]>();
      for (const r of rows) {
        const k = keyOf(r);
        if (k) groups.set(k, [...(groups.get(k) ?? []), r]);
      }
      if (groups.size < 2 || groups.size > 40) return;
      const lines = [...groups].map(([k, g]) => `${k}: ${g.length} rows${sums.slice(0, 3).map((c) => `, ${c.h} ${plain(sum(g, c.i))}`).join("")}`);
      out.push(`Per ${what}: ${lines.join("; ")}`);
    };
    for (const c of col.filter((x) => x.date).slice(0, 1)) {
      by(`day (${c.h})`, (r) => String(r[c.i] ?? "").slice(0, 10));
      by(`month (${c.h})`, (r) => String(r[c.i] ?? "").slice(0, 7));
    }
    // Names that come back: model, salesperson, payment type.
    for (const c of col.filter((x) => !x.number && !x.date && x.distinct >= 2 && x.distinct <= 25 && x.distinct < x.filled && !CODE.test(x.h)).slice(0, 4))
      by(`"${c.h}"`, (r) => String(r[c.i] ?? ""));
  }
  out.push("Rows:", ...body.map((r) => r.join(" | ")));
  return out.join("\n");
}

export function readSheet(bytes: Uint8Array, csv: boolean): string {
  // raw: typed dates and long numbers stay as they are written (the library would read 5/12/2026 as May 12).
  const options: XLSX.ParsingOptions = { raw: true, cellNF: true, cellFormula: false, cellHTML: false, sheetRows: MAX_ROWS };
  const book = csv
    ? XLSX.read(new TextDecoder().decode(bytes).replace(/^\uFEFF/, ""), { ...options, type: "string" })
    : XLSX.read(bytes, { ...options, type: "array" });
  return book.SheetNames.slice(0, MAX_SHEETS)
    .flatMap((n) => {
      const all = cells(book.Sheets[n]);
      return all.length ? [sheetText(n, all)] : [];
    })
    .join("\n\n");
}
