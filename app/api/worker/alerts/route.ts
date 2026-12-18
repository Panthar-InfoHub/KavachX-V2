// POST /api/worker/alerts — the watcher saw a rule hit and has uploaded the clip to R2 (watcher/…).
// Body: { cameraId, ruleId, startTime, endTime, reason, confidence?, r2Key, bytes }
// Reply: { ok, alertId } | { ok, ignored: "cool-down" | "rule paused" … } | 400
// Header: Authorization: Bearer <WORKER_TOKEN>
import { NextRequest, NextResponse } from "next/server";
import { alertBody, createWatcherAlert, denyUnlessWorker, readBody } from "@/lib/worker";

export async function POST(request: NextRequest) {
  const denied = denyUnlessWorker(request);
  if (denied) return denied;
  const body = await readBody(request, alertBody);
  if ("reply" in body) return body.reply;
  const result = await createWatcherAlert(body.data);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
