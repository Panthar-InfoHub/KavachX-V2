import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";
import "./globals.css";

const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], display: "swap" });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Kavach X",
  description: "Search and SOP alerts for your existing CCTV cameras",
};

// Runs before the first paint: applies the saved theme so the page never flashes the wrong one.
const themeScript = `try{if(localStorage.getItem("theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:rounded-button focus:bg-raised focus:px-4 focus:py-2 focus:text-sm"
        >
          Skip to content
        </a>
        <header className="sticky top-0 z-10 border-b border-line bg-overlay backdrop-blur">
          {/* Phones: logo + theme on the first row, menu on its own row. Wider: one 64px row. */}
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-4 pb-2 pt-4 sm:h-16 sm:flex-nowrap sm:px-6 sm:py-0">
            <Link href="/cameras" aria-label="Kairos — home" className="shrink-0 rounded-button">
              {/* White logo on the dark theme, dark logo on the light theme. */}
              <Image src="/kairos-logo.png" alt="Kairos" width={702} height={76} priority className="h-4 w-auto light:hidden" />
              <Image src="/kairos-logo-dark.png" alt="Kairos" width={702} height={76} priority className="hidden h-4 w-auto light:block" />
            </Link>
            <div className="ml-auto shrink-0 sm:order-last">
              <ThemeToggle />
            </div>
            <NavLinks />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
          {children}
        </main>
        <footer className="border-t border-line">
          <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-subtle sm:px-6">Kavach X · AI for your existing CCTV</p>
        </footer>
      </body>
    </html>
  );
}
