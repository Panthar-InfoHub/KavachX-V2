import { Loader2 } from "lucide-react";

// Shown the instant Play clip is clicked, while the clip is prepared.
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl" aria-busy="true">
      <h1 className="mb-6 text-xl text-fg sm:text-2xl">Loading clip…</h1>
      <div className="flex aspect-[704/576] w-full items-center justify-center gap-2 rounded-card border border-line bg-video text-sm text-on-video">
        <Loader2 size={16} aria-hidden className="animate-spin" />
        Preparing the clip…
      </div>
    </div>
  );
}
