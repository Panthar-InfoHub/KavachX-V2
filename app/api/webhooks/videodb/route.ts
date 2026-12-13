// VideoDB alert webhook. Phase 4: only checks the token. Phase 8 saves alerts.
// VideoDB calls: POST /api/webhooks/videodb?token=<WEBHOOK_TOKEN>
import { NextRequest, NextResponse } from "next/server";
import { secretMatches } from "@/lib/secret";

export async function POST(request: NextRequest) {
  const token =
    request.nextUrl.searchParams.get("token") ??
    request.headers.get("x-webhook-token");

  if (!secretMatches(token, "WEBHOOK_TOKEN")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  return NextResponse.json({ ok: true, note: "webhook stub (Phase 8)" });
}
