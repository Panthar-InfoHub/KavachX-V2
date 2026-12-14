// VideoDB alert webhook: POST /api/webhooks/videodb?token=<WEBHOOK_TOKEN>
// Body (seen 13 Dec): { event_id: "alert-<alertId>", label, confidence, explanation,
//   timestamp, start_time, end_time, stream_url, player_url }
import { after, NextRequest, NextResponse } from "next/server";
import { secretMatches } from "@/lib/secret";
import { prisma } from "@/lib/prisma";
import { saveAlertClip } from "@/lib/clip-store";

// Saving the clip to R2 runs after the reply (~10 s); allow time for it.
export const maxDuration = 60;

type Payload = {
  event_id?: string;
  label?: string;
  confidence?: number;
  explanation?: string;
  start_time?: string;
  end_time?: string;
  stream_url?: string;
  player_url?: string;
};

export async function POST(request: NextRequest) {
  const token =
    request.nextUrl.searchParams.get("token") ?? request.headers.get("x-webhook-token");
  if (!secretMatches(token, "WEBHOOK_TOKEN")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: Payload;
  try {
    body = (await request.json()) as Payload;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }

  // "alert-42fbff5398b0a4c6" → "42fbff5398b0a4c6"
  const alertId = body.event_id?.replace(/^alert-/, "");
  if (!alertId) return NextResponse.json({ error: "missing event_id" }, { status: 400 });

  // Always answer 200 for things we ignore, so VideoDB doesn't retry them.
  const rule = await prisma.rule.findUnique({ where: { videodbAlertId: alertId } });
  if (!rule) return NextResponse.json({ ok: true, ignored: "unknown alert" });
  if (rule.status !== "active") return NextResponse.json({ ok: true, ignored: `rule ${rule.status}` });

  const now = new Date();
  const start = parseTime(body.start_time) ?? now;
  const end = parseTime(body.end_time) ?? start;

  // Cool-down: one alert per rule per N minutes (VideoDB sends one every ~12 s while it matches).
  if (rule.cooldownMinutes > 0) {
    const recent = await prisma.alert.findFirst({
      where: {
        ruleId: rule.id,
        startTime: { gt: new Date(start.getTime() - rule.cooldownMinutes * 60_000) },
      },
      select: { id: true },
    });
    if (recent) return NextResponse.json({ ok: true, ignored: "cool-down" });
  }

  const alert = await prisma.alert.create({
    data: {
      type: "SOP",
      ruleId: rule.id,
      cameraId: rule.cameraId,
      startTime: start,
      endTime: end,
      confidence: typeof body.confidence === "number" ? body.confidence : null,
      reason: body.explanation?.slice(0, 1000) ?? body.label ?? "Rule matched",
      // The direct video link: our own /clip page plays it (older alerts saved a player link instead).
      clipUrl: body.stream_url ?? body.player_url ?? null,
    },
  });

  // Answer the AI service at once; save the clip to R2 in the background.
  // If this fails, the health check retries it within 30 min.
  after(() => saveAlertClip(alert.id).catch((e) => console.error("Clip save failed:", (e as Error).message)));

  return NextResponse.json({ ok: true, alertId: alert.id });
}

function parseTime(s?: string): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
