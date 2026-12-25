"use client";

import { useTransition } from "react";
import { RotateCw } from "lucide-react";
import { refreshCreditAction } from "./actions";

/** Refresh next to the AI credit: the credit is remembered for ~1 minute, this fetches it fresh. */
export function RefreshCreditButton() {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => refreshCreditAction())}
      title="Refresh AI credit"
      aria-label="Refresh AI credit"
      className="inline-flex h-8 w-8 pointer-coarse:h-11 pointer-coarse:w-11 shrink-0 items-center justify-center rounded-button text-subtle transition-colors hover:bg-sunken hover:text-fg disabled:cursor-wait"
    >
      <RotateCw size={16} aria-hidden className={pending ? "animate-spin" : ""} />
    </button>
  );
}
