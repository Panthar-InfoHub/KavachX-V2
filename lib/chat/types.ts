// Shared by the chat page (browser) and its routes.
/** moments = the clips shown under an earlier answer, so a follow-up can point at them. */
export type Turn = { role: "user" | "assistant"; text: string; moments?: ChatMoment[] };
/** A moment under an answer. href = its clip; null = the video is no longer kept. */
export type ChatMoment = { label: string; href: string | null };
export type ChatReply = { text: string; moments: ChatMoment[] };

/** A photo or document the owner attached. */
export type Attached = { id: string; name: string; mime: string };
/** Something the owner told us, kept for later answers. */
export type SavedFact = { id: string; text: string };
export type Message = Turn & { id?: string; moments?: ChatMoment[]; files?: Attached[]; saved?: SavedFact[] };

/** What POST /api/chat answers. saved = what was learned from the question and its files. */
export type AskReply = ChatReply & { chatId: string; saved: SavedFact[] };
export type ChatListItem = { id: string; title: string; updatedAt: string };
export type SavedInfo = {
  facts: (SavedFact & { createdAt: string; file: string | null })[];
  files: (Attached & { about: string; bytes: number; createdAt: string })[];
};

/** Shown when the assistant itself fails, after a second try. */
export const OUR_PROBLEM = "Sorry, there is a problem on our side, not yours. We are working on it. Please try again in a few minutes.";

export const MAX_QUESTION = 2_000;
/** Earlier messages the assistant sees, so "and yesterday?" makes sense. */
export const MAX_TURNS = 10;
export const MAX_FILES = 3;
/** Per file. The hosting refuses requests above 4.5 MB. */
export const MAX_BYTES = 4_000_000;
/** For the file picker. */
export const ACCEPT = "image/*,.heic,.heif,.pdf,.xlsx,.xls,.csv,.docx,.txt";
