// GET /api/clip?<same as /clip> → { src, cover }: the video for the player inside the chat.
import { connection } from "next/server";
import { NO_STORE, refuseOthers } from "@/lib/chat/own-page";
import { findClip } from "@/lib/clip";

// Cutting a clip takes a few seconds; saving one to R2 can run after the answer (~10 s).
export const maxDuration = 60;

export async function GET(req: Request) {
  await connection();
  const no = refuseOthers(req);
  if (no) return no;
  try {
    const { src, cover } = await findClip(Object.fromEntries(new URL(req.url).searchParams));
    return Response.json({ src, cover }, NO_STORE);
  } catch (e) {
    // The chat never tells how things work, so the exact reason only goes to the server log.
    console.error(`chat clip: ${(e as Error).message}`);
    return Response.json({ error: "This clip can't be shown. Clips are only kept for a short time; if this one is new, please try again in a moment." }, { status: 404 });
  }
}
