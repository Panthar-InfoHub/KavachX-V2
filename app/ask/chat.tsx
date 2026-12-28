"use client";
// The conversation is saved on the server (lib/chat/store.ts). This tab also remembers the open one in
// sessionStorage, so it is there at once after a reload or a look at a clip; a new tab starts empty.
import { Armchair, ArrowRight, ArrowUp, Brain, ChartColumn, Check, Copy, FileText, History, Paperclip, Play, SquarePen, Store, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ACCEPT, type AskReply, type Attached, MAX_FILES, MAX_QUESTION, type Message as Said } from "@/lib/chat/types";
import { button } from "../ui";
import { Panel, type Tab } from "./panel";
import { talk, upload } from "./talk";

type Message = Said & { failed?: boolean };
type Open = { chatId: string | null; messages: Message[] };
/** A file next to the question: being read, ready (done) or refused (error). */
type Draft = { key: number; name: string; preview?: string; done?: Attached; error?: string; stop: AbortController };

const EXAMPLES = [
  { topic: "Busy hours", text: "What were my busiest hours yesterday?", icon: ChartColumn },
  { topic: "Reception desk", text: "When is the reception desk left empty?", icon: Armchair },
  { topic: "Opening times", text: "What time do we really open and close?", icon: Store },
  { topic: "Sales", text: "How can I bring in more sales?", icon: TrendingUp },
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

  // The first question sends the box from the middle to the bottom: it glides there instead of jumping.
  const box = useRef<HTMLFormElement>(null);
  const boxWas = useRef<number | null>(null);
  useLayoutEffect(() => {
    const from = boxWas.current;
    boxWas.current = null;
    if (from === null || !box.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const by = from - box.current.getBoundingClientRect().top;
    box.current.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
  }, [all.length]);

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
    if (!read().messages.length) boxWas.current = box.current?.getBoundingClientRect().top ?? null;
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
  // Ideas that were not asked yet.
  const next = EXAMPLES.filter((e) => !all.some((m) => m.role === "user" && m.text === e.text)).slice(0, 2);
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
      className="flex min-h-[calc(100dvh-11.125rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col lg:min-h-[calc(100dvh-5.75rem)]">
      <div
        className={`mb-6 flex justify-end gap-1 ${empty ? "" : "sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-5 -mx-4 bg-canvas px-4 py-2 sm:-mx-6 sm:px-6 lg:top-0 lg:mx-0 lg:px-0"}`}
      >
        {!empty && <h1 className="sr-only">Ask Kairos</h1>}
        {!empty && (
          <button type="button" onClick={() => { show(NONE); input.current?.focus(); }} className={button.ghost}>
            <SquarePen size={16} aria-hidden /> New chat
          </button>
        )}
        <button type="button" aria-haspopup="dialog" onClick={() => setPanel("chats")} className={button.ghost}>
          <History size={16} aria-hidden /> Past Chats
        </button>
        <button type="button" aria-haspopup="dialog" onClick={() => setPanel("saved")} className={button.ghost}>
          <Brain size={16} aria-hidden /> Memory
        </button>
      </div>

      <div role="log" aria-label="Conversation" aria-live="polite" className={empty ? "" : "mx-auto w-full max-w-3xl flex-1 space-y-6 pb-8"}>
        {all.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="enter ml-auto flex w-fit max-w-[85%] flex-col items-end gap-2">
              {m.files?.map((f) => <Sent key={f.id} file={f} />)}
              {(m.text || !m.files?.length) && (
                <p className="max-w-full whitespace-pre-wrap break-words rounded-card rounded-br-[4px] border border-line bg-surface px-5 py-3 text-base text-fg">{m.text || "File deleted"}</p>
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
        {!busy && last?.role === "assistant" && !last.failed && next.length > 0 && (
          <ul aria-label="Ask next" className="enter flex flex-wrap gap-2">
            {next.map(({ text, icon: Icon }) => (
              <li key={text}>
                <button
                  type="button"
                  onClick={() => void ask(text)}
                  className="inline-flex min-h-9 items-center gap-2 rounded-button border border-line px-3 py-1.5 text-left text-xs font-medium text-muted transition duration-150 hover:border-line-strong hover:bg-surface hover:text-fg active:scale-[0.98] pointer-coarse:min-h-11"
                >
                  <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
                  {text}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div ref={end} className="scroll-mb-40" />
      </div>

      {empty && (
        <div className="mx-auto mt-auto w-full max-w-3xl pb-6 sm:pb-8">
          <h1 className="text-2xl text-fg sm:text-3xl">What would you like to know?</h1>
          <p className="mt-3 text-sm text-pretty text-muted sm:text-base">Ask about your showroom and reception in English, Hindi or Hinglish.</p>
        </div>
      )}

      {/* Before the first question the box is in the middle, with ideas below it; then it stays at the bottom. */}
      <div
        className={
          empty
            ? ""
            : "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 bg-canvas px-4 pb-4 pt-3 sm:-mx-6 sm:px-6 lg:bottom-0 lg:mx-0 lg:px-0 lg:pb-6 lg:-mb-12"
        }
      >
        <form
          ref={box}
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
          className={`mx-auto w-full max-w-3xl rounded-card ${dragging ? "outline-2 outline-offset-8 outline-dashed outline-accent" : ""}`}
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
          <div className={`relative flex flex-wrap items-end gap-1 rounded-card border border-line-strong bg-raised p-2 transition-colors focus-within:border-subtle ${empty ? "shadow-lift sm:p-3" : "shadow-card"}`}>
            {/* A light runs around the box once when the page opens, and for as long as an answer is on its way. */}
            {(empty || busy) && <span aria-hidden className={`ask-light ${busy ? "ask-light-on" : ""}`} />}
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
            <button type="button" aria-label="Attach photos or files" title="Attach photos or files" onClick={() => picker.current?.click()} className={`${button.ghost} h-12! shrink-0 ${empty ? "px-3!" : "w-12! px-0!"}`}>
              <Paperclip size={20} aria-hidden /> {empty && "Add photo or file"}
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
              className={`field-sizing-content max-h-40 min-h-12 min-w-0 resize-none ${empty ? "order-first basis-full sm:min-h-20" : "flex-1"} bg-transparent px-2 py-3 text-base leading-6 text-fg placeholder:text-subtle focus-visible:outline-none`}
            />
            {empty && <span className="ml-auto hidden self-center pr-3 text-xs text-subtle lg:block pointer-coarse:hidden">Press Enter to ask</span>}
            <button type="submit" aria-label="Send" disabled={busy || reading || (!draft.trim() && !ready.length)} className={`${button.primary} h-12! shrink-0 disabled:bg-canvas disabled:text-subtle disabled:opacity-100 ${empty ? "ml-auto px-5! lg:ml-0 pointer-coarse:ml-auto" : "w-12! px-0!"}`}>
              {empty && "Ask"} <ArrowUp size={20} aria-hidden />
            </button>
          </div>
        </form>
      </div>
      {empty && (
        <ul aria-label="Ideas" className="mx-auto mb-auto grid w-full max-w-3xl gap-x-10 pt-4 sm:grid-cols-2 sm:pb-6 sm:pt-8 lg:pb-16">
          {EXAMPLES.map(({ topic, text, icon: Icon }) => (
            <li key={text} className="border-b border-line sm:py-1">
              <button type="button" onClick={() => void ask(text)} className="group -mx-3 flex w-[calc(100%+1.5rem)] items-center gap-4 rounded-inner px-3 py-3 text-left transition-colors hover:bg-surface active:bg-sunken">
                <Icon size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted transition-colors group-hover:text-fg" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted">{topic}</span>
                  <span className="block text-sm font-medium text-fg">{text}</span>
                </span>
                <ArrowRight size={16} aria-hidden className="shrink-0 text-subtle transition duration-200 group-hover:translate-x-1 group-hover:text-fg" />
              </button>
            </li>
          ))}
        </ul>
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
      {!message.failed && <CopyText text={message.text} />}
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

/** Copies an answer, for example to send it on in WhatsApp. */
function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {})}
      className={`${button.ghost} -ml-2 mt-2`}
    >
      {copied ? <Check size={14} aria-hidden className="text-success" /> : <Copy size={14} aria-hidden />}
      <span role="status">{copied ? "Copied" : "Copy"}</span>
    </button>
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
