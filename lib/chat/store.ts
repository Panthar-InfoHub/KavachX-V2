// Saved conversations of the business chat (the owner of the product decided on 28 Dec 2026 to keep them, so
// later answers can use what was said). Server-side only.
// The database connection has no transactions, so the order of the writes matters: a half-saved question must
// never look answered.
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Reply } from "./chat";
import { type Fact, type Owner, saveFacts } from "./owner";
import { type AskReply, type ChatListItem, type ChatMoment, MAX_TURNS, type Message, type SavedInfo, type Turn } from "./types";

/** Newest facts and files the assistant knows about. */
const KNOWN_FACTS = 150;
const KNOWN_FILES = 30;

const attachedLine = (files: { name: string; about: string }[]) => files.map((f) => `[Attached file "${f.name}": ${f.about}]`).join(" ");

export type Sent = { id: string; name: string; about: string; business: boolean; facts: unknown };

/** The files of a new message: only ones that were never sent before. */
export const sentFiles = (ids: string[]): Promise<Sent[]> =>
  ids.length
    ? prisma.chatFile.findMany({ where: { id: { in: ids }, sentAt: null }, select: { id: true, name: true, about: true, business: true, facts: true } })
    : Promise.resolve([]);

/** Earlier messages of a chat as the assistant sees them. null = there is no such chat (deleted meanwhile). */
export async function earlierTurns(chatId: string): Promise<Turn[] | null> {
  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
    select: { messages: { orderBy: { createdAt: "desc" }, take: MAX_TURNS - 1, select: { role: true, text: true, moments: true, files: { select: { name: true, about: true } } } } },
  });
  return chat && chat.messages.reverse().map((m) => ({ role: m.role as Turn["role"], text: [attachedLine(m.files), m.text].filter(Boolean).join(" ").slice(0, 3_000), moments: (m.moments as ChatMoment[] | null) ?? undefined }));
}

export const newTurn = (text: string, files: Sent[]): Turn => ({ role: "user", text: [attachedLine(files), text].filter(Boolean).join(" ") });

export async function loadOwner(here: string[]): Promise<Owner> {
  const [facts, files] = await Promise.all([
    prisma.ownerFact.findMany({ orderBy: { createdAt: "desc" }, take: KNOWN_FACTS }),
    prisma.chatFile.findMany({
      where: { business: true, OR: [{ sentAt: { not: null } }, { id: { in: here } }] },
      select: { id: true, name: true, about: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: KNOWN_FILES,
    }),
  ]);
  return {
    facts,
    files: files.map((f) => ({ ...f, here: here.includes(f.id) })),
    contents: async (ids) => {
      const rows = await prisma.chatFile.findMany({ where: { id: { in: ids } }, select: { id: true, content: true } });
      return new Map(rows.map((r) => [r.id, r.content]));
    },
  };
}

export async function saveAnswer(chatId: string | null, text: string, files: Sent[], r: Reply): Promise<AskReply> {
  const now = Date.now();
  let id = chatId;
  if (!id) {
    id = randomUUID();
    const title = (text || files[0]?.name || "Chat").replace(/\s+/g, " ").trim();
    await prisma.chat.create({ data: { id, title: title.length > 80 ? `${title.slice(0, 79).trimEnd()}…` : title } });
  }
  const mine = randomUUID();
  await prisma.chatMessage.createMany({
    data: [
      { id: mine, chatId: id, role: "user", text, createdAt: new Date(now) },
      { id: randomUUID(), chatId: id, role: "assistant", text: r.text, moments: r.moments, createdAt: new Date(now + 1) },
    ],
  });
  if (files.length) await prisma.chatFile.updateMany({ where: { id: { in: files.map((f) => f.id) } }, data: { chatId: id, messageId: mine, sentAt: new Date(now) } });
  await prisma.chat.updateMany({ where: { id }, data: { updatedAt: new Date(now) } });
  const saved = [];
  for (const f of files) if (f.business) saved.push(...(await saveFacts(f.facts as Fact[], { messageId: mine, fileId: f.id })));
  // The owner's own words come last, so they win over a figure in the file.
  saved.push(...(await saveFacts(r.told, { messageId: mine })));
  return { text: r.text, moments: r.moments, chatId: id, saved };
}

// ---------- for the page ----------

export async function listChats(): Promise<ChatListItem[]> {
  const rows = await prisma.chat.findMany({ orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, title: true, updatedAt: true } });
  return rows.map((c) => ({ ...c, updatedAt: c.updatedAt.toISOString() }));
}

export async function openChat(id: string): Promise<Message[] | null> {
  const chat = await prisma.chat.findUnique({
    where: { id },
    select: {
      messages: {
        orderBy: { createdAt: "asc" },
        take: 400,
        select: {
          id: true, role: true, text: true, moments: true,
          files: { select: { id: true, name: true, mime: true } },
          facts: { select: { id: true, text: true }, orderBy: { createdAt: "asc" } },
        },
      },
    },
  });
  if (!chat) return null;
  // What was learned from a question is shown under its answer.
  return chat.messages.map((m, i, all) => ({
    id: m.id,
    role: m.role as Turn["role"],
    text: m.text,
    moments: (m.moments as ChatMoment[] | null) ?? undefined,
    files: m.files,
    saved: m.role === "assistant" ? all[i - 1]?.facts : undefined,
  }));
}

export async function savedInfo(): Promise<SavedInfo> {
  const [facts, files] = await Promise.all([
    prisma.ownerFact.findMany({ orderBy: { createdAt: "desc" }, take: 500, select: { id: true, text: true, createdAt: true, file: { select: { name: true } } } }),
    prisma.chatFile.findMany({ where: { sentAt: { not: null } }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, name: true, mime: true, about: true, bytes: true, createdAt: true } }),
  ]);
  return {
    facts: facts.map((f) => ({ id: f.id, text: f.text, createdAt: f.createdAt.toISOString(), file: f.file?.name ?? null })),
    files: files.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })),
  };
}
