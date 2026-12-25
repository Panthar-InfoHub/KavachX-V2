"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { menu } from "./menu";

/** The left menu on wide screens. Phones and tablets use the bottom bar (bottom-nav.tsx). */
export function NavLinks({ reviewCount }: { reviewCount: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="mt-8 hidden lg:block">
      <ul className="flex flex-col gap-1">
        {menu.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-10 items-center gap-3 rounded-button px-3 text-sm transition-colors pointer-coarse:h-12 ${
                  active
                    ? "bg-rail-raised font-medium text-rail-fg"
                    : "text-rail-muted hover:bg-rail-raised hover:text-rail-fg"
                }`}
              >
                <Icon size={16} aria-hidden className="shrink-0" />
                {label}
                {href === "/alerts" && <span className="ml-auto flex">{reviewCount}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Phones and tablets: Alerts as a bell at the top, with the number waiting for a review. */
export function AlertsBell({ reviewCount }: { reviewCount: React.ReactNode }) {
  const active = usePathname().startsWith("/alerts");
  return (
    <Link
      href="/alerts"
      aria-label="Alerts"
      aria-current={active ? "page" : undefined}
      className={`relative flex h-11 w-14 items-center justify-center rounded-button transition-colors ${
        active ? "bg-rail-raised text-rail-fg" : "text-rail-muted hover:bg-rail-raised hover:text-rail-fg"
      }`}
    >
      <Bell size={20} aria-hidden />
      <span className="absolute left-1/2 top-0.5 flex">{reviewCount}</span>
    </Link>
  );
}
