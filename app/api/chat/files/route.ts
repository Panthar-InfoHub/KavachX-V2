// POST /api/chat/files (form field "file") → { id, name, mime }. Reads and stores one photo or document;
// it belongs to the chat once its id is sent with a question.
import { after } from "next/server";
import { allowed } from "@/lib/chat/chat";
import { addFile, FileProblem, removeUnsent } from "@/lib/chat/files";
import { NO_STORE, refuseOthers } from "@/lib/chat/own-page";
import { dayKey } from "@/lib/when";

export const maxDuration = 120;

export async function POST(req: Request) {
  const no = refuseOthers(req);
  if (no) return no;
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "The file did not arrive. Please try again." }, { status: 400 });
  try {
    if (!(await allowed(dayKey(new Date()), "chatFileCount"))) return Response.json({ error: "No more files can be added today. Please come back tomorrow." }, { status: 429 });
    after(() => removeUnsent().catch((e) => console.error("chat files clean-up:", e)));
    return Response.json(await addFile(file.name, new Uint8Array(await file.arrayBuffer())), NO_STORE);
  } catch (e) {
    if (e instanceof FileProblem) return Response.json({ error: e.message }, { status: 422 });
    console.error("chat file failed:", e);
    return Response.json({ error: "I couldn't read this file just now. Please try again in a moment." }, { status: 503 });
  }
}
