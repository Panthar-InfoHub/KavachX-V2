// Ask: the business chat. Chats, files and what the owner tells are saved (lib/chat/store.ts).
import { Chat } from "./chat";
import { tabTitle } from "../menu";

export const metadata = { title: tabTitle("/ask") };

export default function AskPage() {
  return <Chat />;
}
