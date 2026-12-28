"use client";

import { useState, useTransition } from "react";
import { strictRule } from "@/lib/prompts";
import { Loader2 } from "lucide-react";
import { button, card, ErrorNote, field, fieldBase, label } from "../ui";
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

  const tooShort = text.trim().length < 5;

  return (
    <form onSubmit={submit} className={`${card} p-5 sm:p-6`} aria-labelledby="new-rule">
      <h2 id="new-rule" className="text-lg text-fg">
        New watch rule
      </h2>
      <p className="mt-1 text-sm text-muted">It runs while that camera&apos;s AI is on.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_128px]">
        <div>
          <label htmlFor="rule-camera" className={label}>Camera</label>
          <select
            id="rule-camera"
            value={cameraId}
            onChange={(e) => setCameraId(e.target.value)}
            className={`${field} capitalize`}
          >
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rule-cooldown" className={label}>Cool-down (min)</label>
          <input
            id="rule-cooldown"
            type="number"
            min={0}
            max={120}
            value={cooldown}
            onChange={(e) => setCooldown(Number(e.target.value))}
            className={`${field} tabular`}
          />
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="rule-text" className={label}>Alert me when…</label>
        <textarea
          id="rule-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. a person is standing at the reception desk"
          maxLength={300}
          rows={3}
          className={`${fieldBase} resize-none py-2`}
        />
      </div>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Examples">
        {examples.map((ex) => (
          <li key={ex}>
            <button
              type="button"
              onClick={() => setText(ex)}
              className="inline-flex min-h-8 pointer-coarse:min-h-11 items-center rounded-full py-1 text-left border border-line px-3 text-xs text-muted transition-colors hover:border-line-strong hover:text-fg"
            >
              {ex}
            </button>
          </li>
        ))}
      </ul>

      {!tooShort && (
        <div className="mt-4 rounded-button bg-sunken p-3">
          <p className="text-xs font-medium text-subtle">Strict wording sent to the AI</p>
          <p className="mt-1 text-xs text-muted">{strictRule(text)}</p>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3">
        <button type="submit" disabled={pending || tooShort || !cameraId} className={`${button.primary} w-full`}>
          {pending && <Loader2 size={16} aria-hidden className="animate-spin" />}
          {pending ? "Creating…" : "Create watch rule"}
        </button>
        {result &&
          (result.ok ? (
            <p role="status" className="text-xs text-success">
              {result.text}
            </p>
          ) : (
            <ErrorNote>{result.text}</ErrorNote>
          ))}
      </div>
    </form>
  );
}
