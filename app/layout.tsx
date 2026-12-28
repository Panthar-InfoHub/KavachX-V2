import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { BottomNav } from "./bottom-nav";
import { AlertsBell, NavLinks } from "./nav-links";
import { headScript } from "./head-script";
import { Logo } from "./logo";
import { RegisterServiceWorker } from "./pwa";
import { ReviewCount, WatchingNow } from "./rail-status";
import { SmoothScroll } from "./smooth-scroll";
import { ThemeToggle } from "./theme-toggle";
import "./globals.css";

// Headings: Funnel Display, with its cut, sign-like corners. Text: Funnel Sans, made to go with it.
const display = Funnel_Display({ variable: "--font-heading", subsets: ["latin"], display: "swap" });
const text = Funnel_Sans({ variable: "--font-text", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Kavach X",
  description: "Search and SOP alerts for your existing CCTV cameras",
  // Opened from an iPhone's or iPad's home screen: full screen.
  appleWebApp: { capable: true, title: "Kavach X", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#191b1e", // --k-surface of the dark theme: the phone's status bar continues our header (light theme: app/head-script.ts)
  viewportFit: "cover", // use the whole screen; the safe-area paddings keep content clear of the notch
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="dark" className={`${display.variable} ${text.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: headScript }} />
      </head>
      <body className="min-h-dvh pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:rounded-button focus:bg-raised focus:px-4 focus:py-2 focus:text-sm"
        >
          Skip to content
        </a>
        {/* Wide screens: a fixed menu on the left. Phones and tablets: a slim bar on top, the menu at the bottom. */}
        <header className="sticky top-0 z-10 border-b border-line bg-surface pt-[env(safe-area-inset-top)] lg:flex lg:h-dvh lg:flex-col lg:border-b-0 lg:border-r lg:px-4 lg:py-7">
          <div className="flex h-14 items-center justify-between pl-4 pr-2 sm:pl-6 sm:pr-4 lg:h-auto lg:px-3">
            <Link href="/overview" aria-label="Kairos, go to Today" className="rounded-button py-1">
              <Logo />
            </Link>
            <div className="flex items-center gap-1 lg:hidden">
              <AlertsBell
                reviewCount={
                  <Suspense fallback={null}>
                    <ReviewCount />
                  </Suspense>
                }
              />
              <ThemeToggle />
            </div>
          </div>
          <NavLinks
            reviewCount={
              <Suspense fallback={null}>
                <ReviewCount />
              </Suspense>
            }
          />
          <div className="mt-auto hidden items-center justify-between gap-2 border-t border-line pl-3 pt-4 lg:flex">
            <Suspense fallback={<span className="text-xs text-muted">Checking cameras…</span>}>
              <WatchingNow />
            </Suspense>
            <ThemeToggle />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[88rem] px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:px-10 lg:py-9 lg:pb-14">
          {children}
        </main>
        <BottomNav
          status={
            <Suspense fallback={<span className="text-xs text-muted">Checking cameras…</span>}>
              <WatchingNow />
            </Suspense>
          }
        />
        <SmoothScroll />
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
