// GET /api/chat/saved → SavedInfo: what the owner told the chat, and the attached files.
import { connection } from "next/server";
import { NO_STORE, refuseOthers } from "@/lib/chat/own-page";
import { savedInfo } from "@/lib/chat/store";

export async function GET(req: Request) {
  await connection();
  return refuseOthers(req) ?? Response.json(await savedInfo(), NO_STORE);
}
