"use client";
// The drawer on the Ask page: earlier chats, and everything the owner told or sent (with delete).
import { FileText, ImageIcon, MessageSquare, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatListItem, SavedInfo } from "@/lib/chat/types";
import { dayLabel, clock } from "@/lib/when";
import { button, ErrorNote, Shimmer } from "../ui";
import { talk } from "./talk";

export type Tab = "chats" | "saved";
const TABS: [Tab, string][] = [["chats", "Past Chats"], ["saved", "Memory"]];
const when = (iso: string) => `${dayLabel(new Date(iso), new Date())}, ${clock(new Date(iso))}`;

export function Panel(props: {
  tab: Tab;
  onTab: (t: Tab) => void;
  onClose: () => void;
  current: string | null;
  onOpen: (chatId: string) => void;
  /** A chat, a fact or a file was deleted here: the open conversation may show it. */
  onDeleted: (kind: "chat" | "fact" | "file", id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [chats, setChats] = useState<ChatListItem[] | null>(null);
  const [saved, setSaved] = useState<SavedInfo | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    talk<{ chats: ChatListItem[] }>("/api/chat/history").then((r) => setChats(r.chats), (e: Error) => setError(e.message));
    talk<SavedInfo>("/api/chat/saved").then(setSaved, (e: Error) => setError(e.message));
  }, []);

  async function remove(kind: "chat" | "fact" | "file", id: string, question: string) {
    if (!confirm(question)) return;
    setError("");
    try {
      await talk(`/api/chat/${{ chat: "history", fact: "saved", file: "files" }[kind]}/${id}`, { method: "DELETE" });
      if (kind === "chat") setChats((c) => c && c.filter((x) => x.id !== id));
      // Facts from a deleted file go with it, so read the list again.
      else setSaved(await talk<SavedInfo>("/api/chat/saved"));
      props.onDeleted(kind, id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Past Chats and Memory"
      onClose={props.onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="drawer my-0 ml-auto mr-0 h-dvh max-h-none w-full max-w-md bg-surface p-0 text-fg"
    >
      <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2 border-b border-line px-4 pt-2">
          <div role="tablist" className="flex flex-1 gap-4">
            {TABS.map(([id, name]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={props.tab === id}
                onClick={() => props.onTab(id)}
                className={`-mb-px h-12 border-b-3 text-sm font-medium ${props.tab === id ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"}`}
              >
                {name}
              </button>
            ))}
          </div>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className={`${iconButton} size-11`}>
            <X size={20} aria-hidden />
          </button>
        </div>

        <div role="tabpanel" className="flex-1 space-y-6 overflow-y-auto overflow-x-hidden overscroll-contain p-4">
          {error && <ErrorNote>{error}</ErrorNote>}
          {props.tab === "chats" &&
            (!chats ? (
              !error && <Waiting />
            ) : !chats.length ? (
              <p className="text-sm text-muted">No chats yet. Your questions and answers will be listed here.</p>
            ) : (
              <ul className="divide-y divide-line">
                {chats.map((c) => (
                  <Row key={c.id} icon={MessageSquare} onDelete={() => void remove("chat", c.id, "Delete this chat? What you told me stays in Memory.")} what={`chat ${c.title}`}>
                    <button type="button" onClick={() => props.onOpen(c.id)} aria-current={props.current === c.id || undefined} className="w-full text-left">
                      <span className={`line-clamp-2 break-words text-sm ${props.current === c.id ? "font-medium text-accent-text" : "text-fg"}`}>{c.title}</span>
                      <span className="text-xs text-muted">{when(c.updatedAt)}</span>
                    </button>
                  </Row>
                ))}
              </ul>
            ))}
          {props.tab === "saved" &&
            (!saved ? (
              !error && <Waiting />
            ) : !saved.facts.length && !saved.files.length ? (
              <p className="text-sm text-muted">Nothing saved yet. Tell me your sales, holidays or staff names in the chat, or attach a file, and I&apos;ll use it in later answers.</p>
            ) : (
              <>
                {saved.facts.length > 0 && (
                  <section>
                    <h2 className="text-base">What you told me</h2>
                    <ul className="mt-2 divide-y divide-line">
                      {saved.facts.map((f) => (
                        <Row key={f.id} onDelete={() => void remove("fact", f.id, "Delete this? I won't use it in answers any more.")} what={f.text}>
                          <p className="break-words text-sm">{f.text}</p>
                          <p className="break-words text-xs text-muted">{f.file ? `From ${f.file}` : when(f.createdAt)}</p>
                        </Row>
                      ))}
                    </ul>
                  </section>
                )}
                {saved.files.length > 0 && (
                  <section>
                    <h2 className="text-base">Your files</h2>
                    <ul className="mt-2 divide-y divide-line">
                      {saved.files.map((f) => (
                        <Row
                          key={f.id}
                          icon={f.mime.startsWith("image/") ? ImageIcon : FileText}
                          onDelete={() => void remove("file", f.id, "Delete this file? What I learned from it is deleted too.")}
                          what={f.name}
                        >
                          <a href={`/api/chat/files/${f.id}`} target="_blank" rel="noopener" className="break-words text-sm text-accent-text underline-offset-4 hover:underline">
                            {f.name}
                          </a>
                          <p className="break-words text-xs text-muted">{f.about}</p>
                        </Row>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            ))}
        </div>
      </div>
    </dialog>
  );
}

const iconButton = `${button.ghost} shrink-0 px-0!`;

function Row({ icon: Icon, children, onDelete, what }: { icon?: typeof FileText; children: React.ReactNode; onDelete: () => void; what: string }) {
  return (
    <li className="flex items-start gap-3 py-3">
      {Icon && <Icon size={16} aria-hidden className="mt-1 shrink-0 text-muted" />}
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" aria-label={`Delete ${what}`} onClick={onDelete} className={`${iconButton} size-8 pointer-coarse:size-11`}>
        <Trash2 size={16} aria-hidden />
      </button>
    </li>
  );
}

const Waiting = () => (
  <div className="space-y-3" role="status" aria-label="Loading">
    {[0, 1, 2].map((i) => <Shimmer key={i} className="h-12" />)}
  </div>
);
