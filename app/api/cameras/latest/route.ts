// GET /api/cameras/latest → { latestId, problems } — id of the newest new-engine AI description (any camera)
// and the codes of current problems. The Cameras page polls this every 10 s and re-reads itself only
// when a new description arrived or a problem came or went.
import { NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { currentProblems, problemKey } from "@/lib/current-problems";

export async function GET() {
  await connection(); // always fresh, never cached
  const [d, problems] = await Promise.all([
    prisma.description.findFirst({ orderBy: { capturedAt: "desc" }, select: { id: true } }),
    currentProblems(),
  ]);
  return NextResponse.json({ latestId: d?.id ?? null, problems: problemKey(problems) }, { headers: { "Cache-Control": "no-store" } });
}
