import { Bell, Cctv, FileText, LayoutDashboard, ListChecks, Search, Settings } from "lucide-react";

/** Every page, in the order of the left menu (wide screens). */
export const menu = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/search", label: "Search", icon: Search },
  { href: "/alerts", label: "Alerts", icon: Bell },
  { href: "/cameras", label: "Cameras", icon: Cctv },
  { href: "/rules", label: "Rules", icon: ListChecks },
  { href: "/reports", label: "Reports", icon: FileText },
  { href: "/settings", label: "Settings", icon: Settings },
];

const page = (href: string) => menu.find((m) => m.href === href)!;

/** Phones and tablets: the bottom bar, with Overview in the middle (More is the fifth place). */
export const bottomBar = ["/search", "/cameras", "/overview", "/rules"].map(page);
/** Under More. Alerts is not here: it is the bell at the top. */
export const underMore = ["/reports", "/settings"].map(page);
