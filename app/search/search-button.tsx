"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { button } from "../ui";

/** The screen's primary action. Says "Finding…" the moment it's pressed. */
export function SearchButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${button.primary} disabled:cursor-wait h-12! shrink-0 sm:w-28`}>
      {pending && <Loader2 size={16} aria-hidden className="animate-spin" />}
      {pending ? "Finding…" : "Find"}
    </button>
  );
}
