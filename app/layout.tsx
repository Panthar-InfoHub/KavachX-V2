import type { Metadata, Viewport } from "next";
import { Zalando_Sans, Zalando_Sans_Expanded } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { BottomNav } from "./bottom-nav";
import { AlertsBell, NavLinks } from "./nav-links";
import { headScript } from "./head-script";
import { RegisterServiceWorker } from "./pwa";
import { ReviewCount, WatchingNow } from "./rail-status";
import { ThemeToggle } from "./theme-toggle";
import "./globals.css";

// Headings: the wide cut, close to the shape of the Kairos logo. Text: its normal-width partner.
const display = Zalando_Sans_Expanded({ variable: "--font-heading", subsets: ["latin"], display: "swap", adjustFontFallback: false });
const text = Zalando_Sans({ variable: "--font-text", subsets: ["latin"], display: "swap", adjustFontFallback: false });

export const metadata: Metadata = {
  title: "Kavach X",
  description: "Search and SOP alerts for your existing CCTV cameras",
  // Opened from an iPhone's or iPad's home screen: full screen, our header behind the status bar.
  appleWebApp: { capable: true, title: "Kavach X", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0f1e3d", // --k-rail: the phone's status bar continues our header
  viewportFit: "cover", // use the whole screen; the safe-area paddings keep content clear of the notch
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: headScript }} />
      </head>
      <body className="min-h-full pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:rounded-button focus:bg-raised focus:px-4 focus:py-2 focus:text-sm"
        >
          Skip to content
        </a>
        {/* Wide screens: a fixed menu on the left. Phones and tablets: a slim bar on top, the menu at the bottom. */}
        <header className="sticky top-0 z-10 bg-rail pt-[env(safe-area-inset-top)] text-rail-fg lg:flex lg:h-screen lg:flex-col lg:border-r lg:border-rail-line lg:px-4 lg:py-6">
          <div className="flex h-14 items-center justify-between pl-4 pr-2 sm:pl-6 sm:pr-4 lg:h-auto lg:px-3">
            <Link href="/overview" aria-label="Kairos, go to overview" className="rounded-button py-1">
              <Image src="/kairos-logo.png" alt="Kairos" width={702} height={76} priority className="h-4 w-auto" />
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
          <div className="mt-auto hidden items-center justify-between gap-2 border-t border-rail-line pl-3 pt-4 lg:flex">
            <Suspense fallback={<span className="text-xs text-rail-muted">Checking cameras…</span>}>
              <WatchingNow />
            </Suspense>
            <ThemeToggle />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-7xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
        <BottomNav
          status={
            <Suspense fallback={<span className="text-xs text-rail-muted">Checking cameras…</span>}>
              <WatchingNow />
            </Suspense>
          }
        />
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
