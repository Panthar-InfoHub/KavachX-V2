// GET /api/chat/files/<id> → the file itself. DELETE → removes it and what was learned from it.
import { removeFile } from "@/lib/chat/files";
import { refuseOthers } from "@/lib/chat/own-page";
import { prisma } from "@/lib/prisma";
import { getObject } from "@/lib/r2";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const no = refuseOthers(req);
  if (no) return no;
  const { id } = await params;
  const file = await prisma.chatFile.findUnique({ where: { id }, select: { key: true, name: true, mime: true } });
  const bytes = file && (await getObject(file.key));
  if (!file || !bytes) return Response.json({ error: "This file is no longer there." }, { status: 404 });
  const show = /^image\/|^application\/pdf$/.test(file.mime);
  return new Response(bytes, {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `${show ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const no = refuseOthers(req);
  if (no) return no;
  await removeFile((await params).id);
  return Response.json({ ok: true });
}
