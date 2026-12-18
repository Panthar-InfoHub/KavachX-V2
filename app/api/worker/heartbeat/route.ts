// POST /api/worker/heartbeat — every minute: "I'm alive" + AI usage counts since the last heartbeat.
// Body: { cameras: [{ cameraId, framesSeen, framesSkipped, aiCalls, inputTokens, outputTokens, estCostUsd }] }
// Header: Authorization: Bearer <WORKER_TOKEN>
import { NextRequest, NextResponse } from "next/server";
import { denyUnlessWorker, heartbeatBody, readBody, recordHeartbeat } from "@/lib/worker";

export async function POST(request: NextRequest) {
  const denied = denyUnlessWorker(request);
  if (denied) return denied;
  const body = await readBody(request, heartbeatBody);
  if ("reply" in body) return body.reply;
  return NextResponse.json({ ok: true, serverTime: new Date().toISOString(), ...(await recordHeartbeat(body.data)) });
}
