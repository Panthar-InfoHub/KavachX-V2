// POST /api/chat { chatId?, text, files: [ids from /api/chat/files] } → AskReply (lib/chat/types.ts).
// Question, answer and what the owner told us are saved after the answer was made (lib/chat/store.ts), so a
// failed question can simply be sent again.
import { z } from "zod";
import { reply } from "@/lib/chat/assistant";
import { OFF_TOPIC, type Reply } from "@/lib/chat/chat";
import { NO_STORE, refuseOthers } from "@/lib/chat/own-page";
import { earlierTurns, loadOwner, newTurn, saveAnswer, sentFiles } from "@/lib/chat/store";
import { MAX_FILES, MAX_QUESTION } from "@/lib/chat/types";

export const maxDuration = 120;

const id = z.string().min(1).max(60);
const body = z.object({
  chatId: id.nullish(),
  text: z.string().trim().max(MAX_QUESTION),
  files: z.array(id).max(MAX_FILES).default([]),
});

export async function POST(req: Request) {
  const no = refuseOthers(req);
  if (no) return no;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (!parsed.data.text && !parsed.data.files.length))
    return Response.json({ error: "Please type a shorter question and try again." }, { status: 400 });
  const { text, files: ids } = parsed.data;
  try {
    const [earlier, files, owner] = await Promise.all([
      parsed.data.chatId ? earlierTurns(parsed.data.chatId) : [],
      sentFiles(ids),
      loadOwner(ids),
    ]);
    if (files.length < ids.length) return Response.json({ error: "An attached file is no longer there. Please attach it again." }, { status: 400 });
    // A file that has nothing to do with the business gets the same sentence as an off-topic question.
    const answer: Reply =
      !text && files.every((f) => !f.business)
        ? { text: OFF_TOPIC, moments: [], told: [] }
        : await reply([...(earlier ?? []), newTurn(text, files)], owner, text !== "");
    // earlier = null: the chat was deleted meanwhile, so this starts a new one.
    return Response.json(await saveAnswer(earlier ? (parsed.data.chatId ?? null) : null, text, files, answer), NO_STORE);
  } catch (e) {
    console.error("chat failed:", e);
    return Response.json({ error: "I couldn't answer just now. Please try again in a moment." }, { status: 503 });
  }
}
