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

  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-rail-line bg-rail pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-xl grid-cols-5 px-1">
          {bottomBar.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <li key={href}>
                <Link href={href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
                  <span className={pillClass(active)}>
                    <Icon size={20} aria-hidden />
                  </span>
                  {label}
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
        className="sheet mx-auto mb-0 mt-auto w-full max-w-xl rounded-t-[20px] bg-rail p-0 text-rail-fg lg:hidden"
      >
        <div className="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between pl-2">
            <h2 className="text-lg">More</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => sheet.current?.close()}
              className="inline-flex h-11 w-11 items-center justify-center rounded-button text-rail-muted hover:bg-rail-raised hover:text-rail-fg"
            >
              <X size={20} aria-hidden />
            </button>
          </div>
          <ul className="space-y-1">
            {underMore.map(({ href, label, icon: Icon }) => {
              const active = pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => sheet.current?.close()}
                    className={`flex h-14 items-center gap-4 rounded-card px-4 text-base ${
                      active ? "bg-rail-raised font-medium" : "hover:bg-rail-raised"
                    }`}
                  >
                    <Icon size={20} aria-hidden className="text-rail-muted" />
                    {label}
                    <ChevronRight size={16} aria-hidden className="ml-auto text-rail-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
          <InstallApp />
          <div className="border-t border-rail-line px-2 pt-4">{status}</div>
        </div>
      </dialog>
    </>
  );
}

const itemClass = (active: boolean) =>
  `flex h-full w-full flex-col items-center justify-center gap-1 text-[0.75rem] leading-none focus-visible:-outline-offset-2 ${
    active ? "font-medium text-rail-fg" : "text-rail-muted"
  }`;

const pillClass = (active: boolean) =>
  `flex h-8 w-14 items-center justify-center rounded-full transition-colors ${active ? "bg-rail-raised" : ""}`;
