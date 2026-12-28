// GET /api/chat/history → { chats: ChatListItem[] }, newest first.
import { connection } from "next/server";
import { NO_STORE, refuseOthers } from "@/lib/chat/own-page";
import { listChats } from "@/lib/chat/store";

export async function GET(req: Request) {
  await connection();
  return refuseOthers(req) ?? Response.json({ chats: await listChats() }, NO_STORE);
}
