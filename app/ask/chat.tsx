"use client";
// The conversation is saved on the server (lib/chat/store.ts). This tab also remembers the open one in
// sessionStorage, so it is there at once after a reload or a look at a clip; a new tab starts empty.
import { Armchair, ArrowUp, Brain, ChartColumn, Check, FileText, History, Paperclip, Play, SquarePen, Store, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ACCEPT, type AskReply, type Attached, MAX_FILES, MAX_QUESTION, type Message as Said } from "@/lib/chat/types";
import { button, card, PageHeader } from "../ui";
import { Panel, type Tab } from "./panel";
import { talk, upload } from "./talk";

type Message = Said & { failed?: boolean };
type Open = { chatId: string | null; messages: Message[] };
/** A file next to the question: being read, ready (done) or refused (error). */
type Draft = { key: number; name: string; preview?: string; done?: Attached; error?: string; stop: AbortController };

const EXAMPLES = [
  { text: "What were my busiest hours yesterday?", icon: ChartColumn },
  { text: "When is the reception desk left empty?", icon: Armchair },
  { text: "What time do we really open and close?", icon: Store },
  { text: "How can I bring in more sales?", icon: TrendingUp },
];

// ---------- the tab's own memory ----------

const KEY = "ask-chat";
const NONE: Open = { chatId: null, messages: [] };
let open: Open | null = null;
const listeners = new Set<() => void>();
function read(): Open {
  if (open) return open;
  try {
    open = (JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Open | null) ?? NONE;
  } catch {
    open = NONE;
  }
  return open;
}
function write(next: Partial<Open>) {
  open = { ...read(), ...next };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(open));
  } catch {
    // Private windows may refuse: the page then starts empty after a reload.
  }
  listeners.forEach((l) => l());
}
/** Changes the messages in place, for something that was deleted. */
const change = (f: (m: Message) => Message) => write({ messages: read().messages.map(f) });
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

// ---------- the page ----------

export function Chat() {
  const { chatId, messages: all } = useSyncExternalStore(subscribe, read, () => NONE);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<Draft[]>([]);
  const [note, setNote] = useState("");
  const [dragging, setDragging] = useState(false);
  const [panel, setPanel] = useState<Tab | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const asked = useRef(0);
  const fileKey = useRef(0);
  const reading = files.some((f) => !f.done && !f.error);
  const ready = files.flatMap((f) => f.done ?? []);

  // Keep the newest message in sight: glide to a new one, but open an existing chat at its end at once.
  const seen = useRef(0);
  useEffect(() => {
    const added = all.length - seen.current;
    seen.current = all.length;
    const glide = added >= 0 && added <= 1 && all.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (all.length) end.current?.scrollIntoView({ block: "end", behavior: glide ? "smooth" : "auto" });
  }, [all.length, busy]);

  function attach(list: Iterable<File>) {
    const chosen = [...list];
    const room = MAX_FILES - files.length;
    setNote(chosen.length > room ? `You can add up to ${MAX_FILES} files to one message.` : "");
    for (const file of chosen.slice(0, Math.max(0, room))) {
      const key = ++fileKey.current;
      const stop = new AbortController();
      const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
      setFiles((f) => [...f, { key, name: file.name || "Screenshot", preview, stop }]);
      const update = (x: Partial<Draft>) => setFiles((f) => f.map((y) => (y.key === key ? { ...y, ...x } : y)));
      upload(file, stop.signal).then(
        (done) => {
          // Taken away while it was being read.
          if (stop.signal.aborted) forget(done.id);
          else update({ done });
        },
        (e: Error) => update({ error: e.message })
      );
    }
    input.current?.focus({ preventScroll: true });
  }

  const forget = (id: string) => void fetch(`/api/chat/files/${id}`, { method: "DELETE" }).catch(() => {});

  function detach(f: Draft) {
    f.stop.abort();
    if (f.done) forget(f.done.id);
    if (f.preview) URL.revokeObjectURL(f.preview);
    setFiles((all) => all.filter((x) => x.key !== f.key));
    setNote("");
  }

  async function ask(question: string, sent: Attached[] = ready) {
    const text = question.trim();
    if ((!text && !sent.length) || busy || reading) return;
    const mine = ++asked.current;
    write({ messages: [...read().messages.filter((m) => !m.failed), { role: "user", text, files: sent }] });
    setDraft("");
    files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
    setFiles([]);
    setNote("");
    setBusy(true);
    let answer: Message;
    let id = read().chatId;
    try {
      const r = await talk<AskReply>("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: id, text, files: sent.map((f) => f.id) }),
      });
      id = r.chatId;
      answer = { role: "assistant", text: r.text, moments: r.moments, saved: r.saved };
    } catch (e) {
      answer = { role: "assistant", failed: true, text: (e as Error).message };
    }
    if (mine !== asked.current) return; // another chat was opened meanwhile; this one is in the list
    write({ chatId: id, messages: [...read().messages, answer] });
    setBusy(false);
    input.current?.focus({ preventScroll: true });
  }

  function show(next: Open) {
    asked.current++;
    write(next);
    setBusy(false);
    setPanel(null);
  }

  async function openChat(id: string) {
    const mine = ++asked.current;
    setPanel(null);
    setBusy(false);
    try {
      const { messages } = await talk<{ messages: Message[] }>(`/api/chat/history/${id}`);
      if (mine === asked.current) show({ chatId: id, messages });
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  function removed(kind: "chat" | "fact" | "file", id: string) {
    if (kind === "chat" && id === read().chatId) {
      asked.current++;
      write(NONE);
      setBusy(false);
    }
    if (kind === "fact") change((m) => ({ ...m, saved: m.saved?.filter((f) => f.id !== id) }));
    if (kind === "file") {
      change((m) => ({ ...m, files: m.files?.filter((f) => f.id !== id) }));
      // Facts learned from the file went with it.
      const at = read().chatId;
      if (at) talk<{ messages: Message[] }>(`/api/chat/history/${at}`).then(({ messages }) => { if (at === read().chatId) write({ messages }); }, () => {});
    }
  }

  async function unsave(id: string) {
    try {
      await talk(`/api/chat/saved/${id}`, { method: "DELETE" });
      removed("fact", id);
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  const empty = all.length === 0;
  const last = all.at(-1);
  const retry = last?.failed ? all.findLast((m) => m.role === "user") : undefined;

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        attach(e.dataTransfer.files);
      }}
      className="flex min-h-[calc(100dvh-9.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col lg:min-h-[calc(100dvh-5.75rem)]">
      <PageHeader href="/ask" intro={empty ? undefined : ""}>
        <button type="button" aria-haspopup="dialog" onClick={() => setPanel("chats")} className={button.secondary}>
          <History size={16} aria-hidden /> Past Chats
        </button>
        <button type="button" aria-haspopup="dialog" onClick={() => setPanel("saved")} className={button.secondary}>
          <Brain size={16} aria-hidden /> Memory
        </button>
        {!empty && (
          <button type="button" onClick={() => { show(NONE); input.current?.focus(); }} className={button.primary}>
            <SquarePen size={16} aria-hidden /> New chat
          </button>
        )}
      </PageHeader>

      <div role="log" aria-label="Conversation" aria-live="polite" className={empty ? "" : "mx-auto w-full max-w-4xl flex-1 space-y-6 pb-8"}>
        {all.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="enter ml-auto flex w-fit max-w-[85%] flex-col items-end gap-2">
              {m.files?.map((f) => <Sent key={f.id} file={f} />)}
              {(m.text || !m.files?.length) && (
                <p className="max-w-full whitespace-pre-wrap break-words rounded-card rounded-br-[4px] bg-primary px-5 py-3 text-base text-on-primary">{m.text || "File deleted"}</p>
              )}
            </div>
          ) : (
            <Answer key={i} message={m} onUnsave={(id) => void unsave(id)} onMore={() => setPanel("saved")} onRetry={retry && i === all.length - 1 ? () => { write({ messages: all.slice(0, -2) }); void ask(retry.text, retry.files); } : undefined} />
          )
        )}
        {busy && (
          <p role="status" className="flex items-center gap-3 text-sm text-muted">
            <span aria-hidden className="flex gap-1">
              {[0, 150, 300].map((d) => (
                <span key={d} style={{ animationDelay: `${d}ms` }} className="size-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
              ))}
            </span>
            {last?.files?.length ? "Looking at your file" : "Checking your figures"}
          </p>
        )}
        <div ref={end} className="scroll-mb-40" />
      </div>

      {/* Before the first question the box lies on the header, with ideas below it; then it stays at the bottom. */}
      <div
        className={
          empty
            ? ""
            : "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 bg-canvas px-4 pb-4 pt-3 sm:-mx-6 sm:px-6 lg:bottom-0 lg:mx-0 lg:px-0 lg:pb-6 lg:-mb-12"
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
          className={`${empty ? "" : "mx-auto max-w-4xl"} rounded-card ${dragging ? "outline-2 outline-offset-8 outline-dashed outline-accent" : ""}`}
        >
          {files.length > 0 && (
            <ul aria-label="Attached files" className="mb-2 flex flex-wrap gap-2">
              {files.map((f) => (
                <li key={f.key} className={`flex max-w-full items-center gap-2 rounded-button border bg-surface py-1 pl-1 pr-1 text-xs ${f.error ? "border-danger" : "border-line"}`}>
                  {f.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local preview
                    <img src={f.preview} alt="" className="size-10 shrink-0 rounded-button object-cover" />
                  ) : (
                    <span className="inline-flex size-10 shrink-0 items-center justify-center text-muted"><FileText size={20} aria-hidden /></span>
                  )}
                  <span className="min-w-0">
                    <span className="block max-w-48 truncate text-fg">{f.name}</span>
                    <span role={f.error ? "alert" : "status"} className={`block ${f.error ? "text-danger" : "text-muted"}`}>{f.error ?? (f.done ? "Ready" : "Reading…")}</span>
                  </span>
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => detach(f)} className={`${button.ghost} size-8 shrink-0 px-0! pointer-coarse:size-11`}>
                    <X size={16} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {note && <p role="status" className="mb-2 text-xs text-warning">{note}</p>}
          <div className={`flex items-end gap-1 rounded-card border border-line-strong bg-raised p-2 transition-colors focus-within:border-fg ${empty ? "shadow-lift sm:p-3" : "shadow-card"}`}>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              accept={ACCEPT}
              onChange={(e) => {
                attach(e.target.files ?? []);
                e.target.value = ""; // the same file can be chosen again
              }}
            />
            <button type="button" aria-label="Attach photos or files" title="Attach photos or files" onClick={() => picker.current?.click()} className={`${button.ghost} size-12! shrink-0 px-0!`}>
              <Paperclip size={20} aria-hidden />
            </button>
            <label htmlFor="question" className="sr-only">Your question</label>
            <textarea
              ref={input}
              id="question"
              rows={1}
              value={draft}
              maxLength={MAX_QUESTION}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends; Shift + Enter starts a new line. Not while a word is being composed (Hindi keyboards).
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(draft);
                }
              }}
              onPaste={(e) => {
                // A copied screenshot. Text copied from Excel also carries a picture: then the text is wanted.
                if (!e.clipboardData.files.length || e.clipboardData.types.includes("text/plain")) return;
                e.preventDefault();
                attach(e.clipboardData.files);
              }}
              placeholder="Type your question"
              className={`field-sizing-content max-h-40 min-h-12 w-full resize-none bg-transparent px-2 py-3 text-base leading-6 text-fg placeholder:text-subtle focus-visible:outline-none`}
            />
            <button type="submit" aria-label="Send" disabled={busy || reading || (!draft.trim() && !ready.length)} className={`${button.primary} size-12! shrink-0 px-0!`}>
              <ArrowUp size={20} aria-hidden />
            </button>
          </div>
        </form>
      </div>
      {empty && (
        <section className="mt-10">
          <h2 className="text-lg text-fg">Try one of these</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
            {EXAMPLES.map(({ text, icon: Icon }) => (
              <li key={text}>
                <button
                  type="button"
                  onClick={() => void ask(text)}
                  className={`${card} group flex h-full w-full items-center gap-4 p-4 text-left text-sm font-medium text-fg transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift sm:min-h-40 sm:flex-col sm:items-start sm:justify-between sm:p-5 sm:text-base`}
                >
                  <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-inner bg-sunken text-fg transition-colors duration-200 group-hover:bg-primary group-hover:text-on-primary">
                    <Icon size={24} strokeWidth={1.75} aria-hidden />
                  </span>
                  {text}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {panel && <Panel tab={panel} onTab={setPanel} onClose={() => setPanel(null)} current={chatId} onOpen={(id) => void openChat(id)} onDeleted={removed} />}
    </div>
  );
}

/** A file inside a question: a photo is shown, anything else by its name. */
function Sent({ file }: { file: Attached }) {
  const href = `/api/chat/files/${file.id}`;
  // Not every browser can show iPhone pictures (HEIC).
  return /^image\/(?:jpeg|png|webp)$/.test(file.mime) ? (
    <a href={href} target="_blank" rel="noopener" aria-label={`Open ${file.name}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private file, served by our own route */}
      <img src={href} alt={file.name} className="h-40 w-auto max-w-full rounded-card border border-line object-cover" />
    </a>
  ) : (
    <a href={href} target="_blank" rel="noopener" className="inline-flex max-w-full items-center gap-2 rounded-card border border-line bg-surface px-4 py-3 text-sm text-fg hover:border-subtle">
      <FileText size={16} aria-hidden className="shrink-0 text-muted" />
      <span className="truncate">{file.name}</span>
    </a>
  );
}

/** Saved lines shown under an answer; a full bill gives many more. */
const SAVED_SHOWN = 3;

function Answer({ message, onRetry, onUnsave, onMore }: { message: Message; onRetry?: () => void; onUnsave: (id: string) => void; onMore: () => void }) {
  const more = (message.saved?.length ?? 0) - SAVED_SHOWN;
  return (
    <div className="enter max-w-[92%]">
      <Lines text={message.text} failed={message.failed} />
      {onRetry && (
        <button type="button" onClick={onRetry} className={`${button.small} mt-3`}>
          Try again
        </button>
      )}
      {!!message.moments?.length && (
        <ul className="mt-4 divide-y divide-line rounded-inner border border-line bg-surface px-4">
          {message.moments.map((m) => (
            <li key={m.label + m.href} className="flex min-h-12 items-center justify-between gap-4 py-2 text-sm">
              <span className="text-muted tabular">{m.label}</span>
              {m.href ? (
                <Link href={m.href} prefetch={false} className={`${button.small} shrink-0`}>
                  <Play size={12} aria-hidden /> Play clip
                </Link>
              ) : (
                <span className="shrink-0 text-xs text-subtle">Clip no longer kept</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!!message.saved?.length && (
        <ul aria-label="Saved from your message" className="mt-4 space-y-1">
          {message.saved.slice(0, SAVED_SHOWN).map((f) => (
            <li key={f.id} className="flex items-start gap-2 text-xs text-muted">
              <Check size={14} aria-hidden className="mt-1 shrink-0 text-success" />
              <span className="min-w-0 break-words py-0.5">Saved: {f.text}</span>
              <button type="button" aria-label={`Remove: ${f.text}`} onClick={() => onUnsave(f.id)} className="shrink-0 py-0.5 font-medium text-accent-text underline-offset-4 hover:underline pointer-coarse:min-h-11 pointer-coarse:px-2">
                Remove
              </button>
            </li>
          ))}
          {more > 0 && (
            <li>
              <button type="button" onClick={onMore} className="pl-6 text-xs font-medium text-accent-text underline-offset-4 hover:underline pointer-coarse:min-h-11">
                And {more} more saved
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Plain text with "- " lines shown as a list. */
function Lines({ text, failed }: { text: string; failed?: boolean }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const list = /^[-•]\s+/.test(line);
    const t = line.replace(/^[-•]\s+/, "");
    if (list && blocks.at(-1)?.list) blocks.at(-1)!.lines.push(t);
    else blocks.push({ list, lines: [t] });
  }
  return (
    <div className={`space-y-3 break-words text-base ${failed ? "text-danger" : "text-fg"}`}>
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.lines.map((l, n) => <li key={n}>{l}</li>)}
          </ul>
        ) : (
          <p key={i}>{b.lines[0]}</p>
        )
      )}
    </div>
  );
}
