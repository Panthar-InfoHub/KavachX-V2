// Health check trigger. cron-job.org calls it every 30 min with header:
//   Authorization: Bearer <CRON_SECRET>
import { NextRequest, NextResponse } from "next/server";
import { secretMatches } from "@/lib/secret";
import { runHealthCheck } from "@/lib/health";

// Video check waits 10 s; VideoDB calls and a possible reconnect add more.
export const maxDuration = 60;

async function handle(request: NextRequest) {
  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;

  if (!secretMatches(token, "CRON_SECRET")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const results = await runHealthCheck();
    return NextResponse.json({ ok: true, checkedAt: new Date().toISOString(), results });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
