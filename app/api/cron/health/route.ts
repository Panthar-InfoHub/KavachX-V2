// Health check trigger. Phase 4: only checks the secret. Phase 7 runs the checks.
// cron-job.org calls it with header: Authorization: Bearer <CRON_SECRET>
import { NextRequest, NextResponse } from "next/server";
import { secretMatches } from "@/lib/secret";

function handle(request: NextRequest) {
  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;

  if (!secretMatches(token, "CRON_SECRET")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  return NextResponse.json({ ok: true, note: "health stub (Phase 7)" });
}

export const GET = handle;
export const POST = handle;
