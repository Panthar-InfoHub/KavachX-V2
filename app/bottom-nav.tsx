"use client";

// Phones and tablets: the menu within thumb's reach. Four main pages, and More for the rest. Alerts is the bell at the top (nav-links.tsx).
import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Ellipsis, X } from "lucide-react";
import { bottomBar, underMore } from "./menu";
import { InstallApp } from "./pwa";

export function BottomNav({ status }: { status: React.ReactNode }) {
  const pathname = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const inMore = underMore.some((m) => pathname.startsWith(m.href));

  const place = inMore ? bottomBar.length : bottomBar.findIndex((m) => pathname.startsWith(m.href));

  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="relative mx-auto grid h-16 max-w-xl grid-cols-5 px-1">
          {/* Slides to the page you choose. */}
          {place >= 0 && (
            <li
              aria-hidden
              className="absolute left-1 top-2 flex w-[calc((100%-0.5rem)/5)] justify-center transition-transform duration-300 ease-out"
              style={{ transform: `translateX(${place * 100}%)` }}
            >
              <span className="h-8 w-14 rounded-full bg-primary" />
            </li>
          )}
          {bottomBar.map(({ href, label, short, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <li key={href}>
                <Link href={href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
                  <span className={pillClass(active)}>
                    <Icon size={20} aria-hidden />
                  </span>
                  {short ?? label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={() => {
                sheet.current?.showModal();
                setOpen(true);
              }}
              className={itemClass(inMore)}
            >
              <span className={pillClass(inMore)}>
                <Ellipsis size={20} aria-hidden />
              </span>
              More
            </button>
          </li>
        </ul>
      </nav>

      {/* Slides up over the bar. Closes with the X, Esc, a tap outside, or by choosing a page. */}
      <dialog
        ref={sheet}
        aria-label="More"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="sheet mx-auto mb-0 mt-auto w-full max-w-xl rounded-t-card bg-surface p-0 text-fg lg:hidden"
      >
        <div className="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between pl-2">
            <h2 className="text-lg">More</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => sheet.current?.close()}
              className="inline-flex h-11 w-11 items-center justify-center rounded-button text-muted hover:bg-sunken hover:text-fg"
            >
              <X size={20} aria-hidden />
            </button>
          </div>
          <ul className="space-y-1">
            {underMore.map(({ href, label, intro, icon: Icon }) => {
              const active = pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => sheet.current?.close()}
                    className={`flex items-center gap-4 rounded-inner px-4 py-3 ${
                      active ? "bg-sunken" : "hover:bg-sunken"
                    }`}
                  >
                    <Icon size={24} strokeWidth={1.75} aria-hidden className="shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-base font-medium">{label}</span>
                      <span className="block text-xs text-muted">{intro}</span>
                    </span>
                    <ChevronRight size={16} aria-hidden className="ml-auto shrink-0 text-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
          <InstallApp />
          <div className="border-t border-line px-2 pt-4">{status}</div>
        </div>
      </dialog>
    </>
  );
}

const itemClass = (active: boolean) =>
  `flex h-full w-full flex-col items-center justify-center gap-1 text-[0.75rem] leading-none focus-visible:-outline-offset-2 ${
    active ? "font-medium text-fg" : "text-muted"
  }`;

const pillClass = (active: boolean) =>
  `relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${active ? "text-on-primary" : ""}`;
