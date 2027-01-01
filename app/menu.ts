import { BellRing, Cctv, Eye, FileChartColumn, IndianRupee, MessagesSquare, ScanSearch, SlidersHorizontal, Sun } from "lucide-react";

type Page = {
  href: string;
  /** The feature's name: menu, page title and browser tab. */
  label: string;
  /** For the bottom bar on phones, where the full name does not fit. */
  short?: string;
  intro: string;
  icon: typeof Sun;
  /** Starts a new group in the left menu. */
  group?: boolean;
};

/** Every page, in the order of the left menu (wide screens). The one place for feature names. */
export const menu: Page[] = [
  { href: "/overview", label: "Today", intro: "What happened, and how busy it was.", icon: Sun },
  { href: "/ask", label: "Ask Kairos", short: "Ask", intro: "Ask anything about your business. Tell me your own figures or attach a file, and I'll remember them.", icon: MessagesSquare },
  { href: "/search", label: "Moment Finder", short: "Find", intro: "Describe a moment in your own words and watch it again.", icon: ScanSearch },
  { href: "/alerts", label: "Smart Alerts", intro: "What your watch rules caught, newest first. New alerts appear on their own.", icon: BellRing, group: true },
  { href: "/cameras", label: "My Cameras", short: "Cameras", intro: "See what each camera sees, and switch its AI on or off.", icon: Cctv },
  { href: "/rules", label: "Watch Rules", intro: "Say what to watch for, in plain English. You get an alert with a clip when it happens.", icon: Eye },
  { href: "/reports", label: "Business Reports", intro: "Your showroom in plain words, with advice on what to do next. Read it, print it or share it.", icon: FileChartColumn, group: true },
  { href: "/costs", label: "Running Cost", intro: "What the AI costs on each camera, one day at a time.", icon: IndianRupee },
  { href: "/settings", label: "Control Room", intro: "Choose which Kavach AI engine watches your cameras.", icon: SlidersHorizontal },
];

export const page = (href: string) => menu.find((m) => m.href === href)!;
/** Browser tab: "Smart Alerts, Kavach X". */
export const tabTitle = (href: string) => `${page(href).label} | Kavach X`;

/** Phones and tablets: the bottom bar, with Ask Kairos in the middle: phones also open there, next.config.ts (More is the fifth place). */
export const bottomBar = ["/search", "/cameras", "/ask", "/overview"].map(page);
/** Under More. Smart Alerts is not here: it is the bell at the top. */
export const underMore = ["/rules", "/reports", "/costs", "/settings"].map(page);
