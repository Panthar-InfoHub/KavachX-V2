"use client";
// The first download of a day takes up to a minute or two (the report is made then); later ones are quick.
import { Download, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { button } from "../ui";

export function DownloadButton({ kind, primary, name }: { kind: "daily" | "monthly"; primary?: boolean; name: string }) {
  const [state, setState] = useState<"idle" | "working" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setState("working");
    setError(null);
    try {
      const res = await fetch(`/api/reports/${kind}?prepare=1`, { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "The report could not be made just now. Please try again in a few minutes.");
      }
      // A real link, so phones save or open the PDF the way they always do.
      const a = document.createElement("a");
      a.href = `/api/reports/${kind}`;
      a.download = "";
      document.body.append(a);
      a.click();
      a.remove();
      setState("done");
    } catch (e) {
      setState("idle");
      setError(e instanceof TypeError ? "No connection. Check your internet and try again." : (e as Error).message);
    }
  }

  const working = state === "working";
  return (
    <div>
      <button type="button" onClick={download} disabled={working} aria-label={`Download the ${name}`} className={primary ? button.primary : button.secondary}>
        {working ? <LoaderCircle size={16} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <Download size={16} aria-hidden />}
        {working ? "Preparing report" : "Download report"}
      </button>
      <p role="status" className={`mt-3 text-xs ${error ? "text-danger" : "text-muted"}`}>
        {error ?? (working ? "This can take a minute or two the first time each day. Keep this page open." : state === "done" ? "Your download has started." : "PDF")}
      </p>
    </div>
  );
}
