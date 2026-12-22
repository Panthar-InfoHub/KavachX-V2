// GET /api/cameras/latest → { latestId } — id of the newest new-engine AI description (any camera).
// The Cameras page polls this every 10 s and re-reads itself only when a new description arrived.
import { NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  await connection(); // always fresh, never cached
  const d = await prisma.description.findFirst({ orderBy: { capturedAt: "desc" }, select: { id: true } });
  return NextResponse.json({ latestId: d?.id ?? null }, { headers: { "Cache-Control": "no-store" } });
}
