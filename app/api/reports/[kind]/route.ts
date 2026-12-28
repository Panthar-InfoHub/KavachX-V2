// GET /api/reports/daily | monthly          → the PDF
// GET /api/reports/daily?prepare=1          → makes and saves it first, answers { ok } (the page's button
//                                             waits for this, then opens the link above)
import { connection } from "next/server";
import { renderReport } from "@/lib/report/pdf";
import { makeReport, reportFileName } from "@/lib/report/report";

/** The first download of a day works out the figures and writes the text (can take over a minute). */
export const maxDuration = 300;

export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  await connection();
  const { kind } = await params;
  if (kind !== "daily" && kind !== "monthly") return Response.json({ error: "There is no such report." }, { status: 404 });
  try {
    const report = await makeReport(kind);
    if (!report) return Response.json({ error: "There are no figures to report on yet." }, { status: 404 });
    if (new URL(req.url).searchParams.has("prepare")) return Response.json({ ok: true });
    const pdf = await renderReport(report.data, report.words);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${reportFileName(report.data)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    console.error(`report ${kind} failed:`, e);
    return Response.json({ error: "The report could not be made just now. Please try again in a few minutes." }, { status: 500 });
  }
}
