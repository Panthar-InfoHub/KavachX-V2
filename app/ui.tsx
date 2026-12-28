// Shared look for every screen: buttons, fields, cards, tags, page header.
// Colours only through design-token names (see src/styles/tokens.css). Spacing on the 4px grid.

import { page } from "./menu";

/** Base for all buttons: every state designed (hover, active, focus via globals, disabled). */
const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-button text-sm font-medium transition duration-150 active:scale-[0.98] " +
  "disabled:cursor-not-allowed disabled:opacity-50 select-none";

export const button = {
  /** The ONE primary action on a screen. */
  primary: `${buttonBase} h-10 px-4 pointer-coarse:h-11 bg-primary text-on-primary hover:bg-primary-hover`,
  /** Everything else. */
  secondary: `${buttonBase} h-10 px-4 pointer-coarse:h-11 border border-line-strong bg-raised text-fg hover:border-subtle active:bg-sunken`,
  /** Small secondary (inside cards). */
  small: `${buttonBase} h-8 px-3 pointer-coarse:h-11 text-xs border border-line-strong bg-raised text-fg hover:border-subtle active:bg-sunken`,
  /** Quiet text-only button. */
  ghost: `${buttonBase} h-8 px-2 pointer-coarse:h-11 text-xs text-muted hover:bg-sunken hover:text-fg`,
};

/** Text inputs, selects (fieldBase: no fixed height, for textareas). */
export const fieldBase =
  "w-full rounded-button border border-line-strong bg-raised px-3 text-sm text-fg " +
  "placeholder:text-subtle hover:border-subtle focus:border-accent focus:outline-none " +
  "focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50";
export const field = `h-10 pointer-coarse:h-11 ${fieldBase}`;

export const label = "mb-2 block text-xs font-medium text-muted";

/** White panel: the container for a list, a form or a chart. */
export const card = "rounded-card border border-line bg-surface shadow-card";

/** Pills (rounded-full) for tags and filter chips. */
export const tag = {
  neutral: "inline-flex h-7 items-center gap-1.5 rounded-full bg-sunken px-3 text-xs font-medium text-muted",
  accent: "inline-flex h-7 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-xs font-medium text-accent-text",
  success: "inline-flex h-7 items-center gap-1.5 rounded-full bg-success-soft px-3 text-xs font-medium text-success",
  warning: "inline-flex h-7 items-center gap-1.5 rounded-full bg-warning-soft px-3 text-xs font-medium text-warning",
  danger: "inline-flex h-7 items-center gap-1.5 rounded-full bg-danger-soft px-3 text-xs font-medium text-danger",
};

/** Status dot colours (signals only). */
export const dot = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  neutral: "bg-subtle",
};

/** Title block at the top of every page: the feature's name, what it does, and its buttons on the right. */
export function PageHeader(props: { href: string; intro?: React.ReactNode; children?: React.ReactNode }) {
  const { label: name, intro } = page(props.href);
  return (
    <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
      <div className="max-w-2xl">
        <h1 className="text-2xl text-fg">{name}</h1>
        {props.intro !== "" && <p className="mt-2 text-sm text-pretty text-muted">{props.intro ?? intro}</p>}
      </div>
      {props.children && <div className="flex shrink-0 flex-wrap gap-2">{props.children}</div>}
    </header>
  );
}

/** Empty state: left-aligned, says what to do next. */
export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line-strong bg-surface px-6 py-12">
      <p className="text-sm font-medium text-fg">{title}</p>
      {children && <p className="mt-1 text-sm text-muted">{children}</p>}
    </div>
  );
}

/** Error message box. */
export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-button bg-danger-soft px-3 py-2 text-xs text-danger">
      {children}
    </p>
  );
}

/** Loading placeholder block. */
export function Shimmer({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-card bg-sunken ${className}`} />;
}
