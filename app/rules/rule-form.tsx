"use client";

import { useState, useTransition } from "react";
import { strictRule } from "@/lib/prompts";
import { createRuleAction } from "./actions";

const examples = [
  "a person is standing at the reception desk",
  "a person is walking up the stairs",
  "more than two people are at the reception desk",
];

export function RuleForm({ cameras }: { cameras: { id: string; name: string }[] }) {
  const [cameraId, setCameraId] = useState(cameras[0]?.id ?? "");
  const [text, setText] = useState("");
  const [cooldown, setCooldown] = useState(2);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    startTransition(async () => {
      const r = await createRuleAction({ cameraId, text, cooldownMinutes: cooldown });
      if (r.ok) {
        setText("");
        setResult({ ok: true, text: r.message ?? "Rule created." });
      } else {
        setResult({ ok: false, text: r.error });
      }
    });
  }

  const field =
    "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none";

  return (
    <form onSubmit={submit} className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="text-base font-medium text-white">New rule</h2>

      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_140px]">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">Camera</span>
          <select value={cameraId} onChange={(e) => setCameraId(e.target.value)} className={`${field} capitalize`}>
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-400">Cool-down (min)</span>
          <input
            type="number"
            min={0}
            max={120}
            value={cooldown}
            onChange={(e) => setCooldown(Number(e.target.value))}
            className={field}
          />
        </label>
      </div>

      <label className="mt-4 block">
        <span className="mb-1 block text-xs text-slate-400">Alert me when…</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. a person is standing at the reception desk"
          maxLength={300}
          className={field}
        />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {examples.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => setText(ex)}
            className="rounded-full border border-white/10 px-2.5 py-0.5 text-xs text-slate-400 hover:bg-white/5"
          >
            {ex}
          </button>
        ))}
      </div>

      {text.trim().length >= 5 && (
        <div className="mt-4 rounded-lg bg-black/30 px-3 py-2.5">
          <p className="text-xs text-slate-500">Strict wording sent to the AI</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">{strictRule(text)}</p>
        </div>
      )}

      <div className="mt-5 flex items-center gap-3">
        <button
          type="submit"
          disabled={pending || text.trim().length < 5 || !cameraId}
          className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-black hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Creating…" : "Create rule"}
        </button>
        {result && (
          <span className={`text-xs ${result.ok ? "text-emerald-300" : "text-red-300"}`}>{result.text}</span>
        )}
      </div>
    </form>
  );
}
