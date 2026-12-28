// GET /api/chat/history/<id> → { messages }. DELETE → removes the conversation; its files and what was
// learned stay under Saved until they are deleted there.
import { NO_STORE, refuseOthers } from "@/lib/chat/own-page";
import { openChat } from "@/lib/chat/store";
import { prisma } from "@/lib/prisma";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const no = refuseOthers(req);
  if (no) return no;
  const messages = await openChat((await params).id);
  return messages ? Response.json({ messages }, NO_STORE) : Response.json({ error: "This chat was deleted." }, { status: 404 });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const no = refuseOthers(req);
  if (no) return no;
  await prisma.chat.deleteMany({ where: { id: (await params).id } });
  return Response.json({ ok: true });
}
