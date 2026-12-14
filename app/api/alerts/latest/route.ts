// GET /api/alerts/latest → { latestId } — a tiny check the Alerts page polls every 10 s,
// so it only re-reads the whole page when a new alert has arrived.
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { latestAlertId } from "@/lib/alerts";

export async function GET() {
  await connection(); // always fresh, never cached
  return NextResponse.json(
    { latestId: await latestAlertId() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
