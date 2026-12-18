// POST /api/worker/descriptions — a batch of AI results from the watcher, saved for search.
// Body: { descriptions: [{ cameraId, capturedAt, text, peopleCount?, objects?, colours?, isNight?, model, ruleHits? }] }
// Header: Authorization: Bearer <WORKER_TOKEN>
import { NextRequest, NextResponse } from "next/server";
import { denyUnlessWorker, descriptionsBody, readBody, saveDescriptions } from "@/lib/worker";

export async function POST(request: NextRequest) {
  const denied = denyUnlessWorker(request);
  if (denied) return denied;
  const body = await readBody(request, descriptionsBody);
  if ("reply" in body) return body.reply;
  return NextResponse.json({ ok: true, ...(await saveDescriptions(body.data)) });
}
