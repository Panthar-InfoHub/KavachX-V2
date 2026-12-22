"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const menu = [
  { href: "/cameras", label: "Cameras" },
  { href: "/search", label: "Search" },
  { href: "/alerts", label: "Alerts" },
  { href: "/rules", label: "Rules" },
  { href: "/reports", label: "Reports" },
  { href: "/settings", label: "Settings" },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    // Scrolls sideways on small phones instead of wrapping.
    <nav aria-label="Main" className="-mx-2 w-full min-w-0 overflow-x-auto sm:w-auto">
      <ul className="flex items-center gap-0 px-2 sm:gap-1">
        {menu.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-8 items-center whitespace-nowrap rounded-button px-2 text-sm transition-colors sm:px-3 ${
                  active ? "bg-sunken font-medium text-fg" : "text-muted hover:bg-sunken hover:text-fg"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
