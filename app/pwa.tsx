"use client";

// Installing Kavach X as an app: registers the service worker and offers "Install app".
import { useEffect, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
declare global {
  interface Window {
    kavachInstall?: InstallEvent | null;
  }
}

export function RegisterServiceWorker() {
  useEffect(() => {
    // Not in development: a service worker there only gets in the way of live reload.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}

type Way = "button" | "ios" | "none";

function way(): Way {
  const installed =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (installed) return "none";
  if (window.kavachInstall) return "button";
  // iPhones and iPads have no install button; iPads say they are Macs, but have a touch screen.
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return apple ? "ios" : "none";
}

function subscribe(onChange: () => void) {
  window.addEventListener("kavach-install", onChange);
  return () => window.removeEventListener("kavach-install", onChange);
}

export function InstallApp() {
  const how = useSyncExternalStore(subscribe, way, () => "none" as Way);
  const [busy, setBusy] = useState(false);

  if (how === "none") return null;
  if (how === "ios") {
    return (
      <p className="rounded-card bg-rail-raised p-4 text-sm text-rail-muted">
        <span className="font-medium text-rail-fg">Install as an app:</span> tap Share in your browser, then Add to Home
        Screen.
      </p>
    );
  }
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        const e = window.kavachInstall;
        if (!e) return;
        setBusy(true);
        await e.prompt().catch(() => {});
        await e.userChoice.catch(() => {});
        // An offer can be used once; the browser sends a new one if it was turned down.
        window.kavachInstall = null;
        setBusy(false);
        window.dispatchEvent(new Event("kavach-install"));
      }}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-button bg-rail-fg text-sm font-medium text-rail disabled:opacity-60"
    >
      <Download size={16} aria-hidden /> Install app
    </button>
  );
}
