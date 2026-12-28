"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { menu } from "./menu";

/** Height of a menu item with its gap, and the extra space before a new group (px). */
const STEP = 48;
const GROUP = 20;
const place = (i: number) => i * STEP + menu.slice(0, i + 1).filter((m) => m.group).length * GROUP;

/** The left menu on wide screens. Phones and tablets use the bottom bar (bottom-nav.tsx). */
export function NavLinks({ reviewCount }: { reviewCount: React.ReactNode }) {
  const pathname = usePathname();
  const at = menu.findIndex((m) => pathname.startsWith(m.href));

  return (
    <nav aria-label="Main" className="mt-10 hidden min-h-0 overflow-y-auto lg:block">
      <ul className="relative" style={{ height: place(menu.length - 1) + 44 }}>
        {/* Slides to the page you choose. */}
        {at >= 0 && (
          <li
            aria-hidden
            className="absolute inset-x-0 top-0 h-11 rounded-button bg-primary transition-transform duration-300 ease-out"
            style={{ transform: `translateY(${place(at)}px)` }}
          />
        )}
        {menu.map(({ href, label, icon: Icon }, i) => (
          <li key={href} className="absolute inset-x-0" style={{ top: place(i) }}>
            <Link
              href={href}
              aria-current={i === at ? "page" : undefined}
              className={`flex h-11 items-center gap-3 rounded-button px-3 text-sm font-medium transition-colors duration-200 focus-visible:-outline-offset-2 ${
                i === at ? "text-on-primary" : "text-muted hover:bg-sunken hover:text-fg"
              }`}
            >
              <Icon size={20} strokeWidth={1.75} aria-hidden className="shrink-0" />
              {label}
              {href === "/alerts" && <span className="ml-auto flex">{reviewCount}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Phones and tablets: Smart Alerts as a bell at the top, with the number waiting for a review. */
export function AlertsBell({ reviewCount }: { reviewCount: React.ReactNode }) {
  const active = usePathname().startsWith("/alerts");
  return (
    <Link
      href="/alerts"
      aria-label="Smart Alerts"
      aria-current={active ? "page" : undefined}
      className={`relative flex h-11 w-14 items-center justify-center rounded-button transition-colors ${
        active ? "bg-sunken text-fg" : "text-muted hover:bg-sunken hover:text-fg"
      }`}
    >
      <Bell size={20} aria-hidden />
      <span className="absolute left-1/2 top-0.5 flex">{reviewCount}</span>
    </Link>
  );
}
