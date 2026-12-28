// DELETE /api/chat/saved/<id> → forgets one fact the owner told the chat.
import { refuseOthers } from "@/lib/chat/own-page";
import { prisma } from "@/lib/prisma";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const no = refuseOthers(req);
  if (no) return no;
  await prisma.ownerFact.deleteMany({ where: { id: (await params).id } });
  return Response.json({ ok: true });
}
