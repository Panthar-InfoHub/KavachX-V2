"use client";

// The mouse wheel and the keyboard glide instead of jumping in steps, on the page and in scrolling panels.
// Touch keeps the phone's own scrolling. People who ask their device for less motion get normal scrolling.
import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

/** While a drawer or sheet is open, only something inside it may scroll, never the page behind it. */
function mayScroll(event: Event) {
  // Lenis also reports a finger going down or up. Cancelling those would cancel the tap: nothing in the sheet could be pressed.
  if (event.type === "touchstart" || event.type === "touchend") return true;
  const dialog = document.querySelector("dialog:modal");
  if (!dialog) return true;
  for (let el = event.target as Element | null; el && dialog.contains(el); el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  }
  if (event.cancelable) event.preventDefault();
  return false;
}

export function SmoothScroll() {
  useEffect(() => {
    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.14, // how fast it catches up with the wheel: lower = longer glide
      allowNestedScroll: "smooth",
      smoothKeyboard: true,
      respectReducedMotion: true,
      stopInertiaOnNavigate: true,
      virtualScroll: ({ event }) => {
        // Lenis measures a page that just grew only after 0.25 s, and would lose the first turn of the wheel on it.
        if (document.documentElement.scrollHeight - window.innerHeight !== lenis.limit) lenis.resize();
        return mayScroll(event);
      },
    });
    return () => lenis.destroy();
  }, []);

  return null;
}
