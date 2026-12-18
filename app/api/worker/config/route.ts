// GET /api/worker/config — the watcher reads this every 60 s: which cameras it handles
// (effective engine WATCHER), whether each is On, its AI instructions and active rules.
// Header: Authorization: Bearer <WORKER_TOKEN>
import { NextRequest, NextResponse, connection } from "next/server";
import { denyUnlessWorker, workerConfig } from "@/lib/worker";

export async function GET(request: NextRequest) {
  await connection(); // always fresh, never cached
  const denied = denyUnlessWorker(request);
  if (denied) return denied;
  return NextResponse.json(await workerConfig(), { headers: { "Cache-Control": "no-store" } });
}
