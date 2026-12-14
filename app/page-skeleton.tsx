import { PageHeader, Shimmer } from "./ui";

// Shown the instant you open a page, while its data loads (used by each page's loading.tsx).
export function PageSkeleton({ title }: { title: string }) {
  return (
    <div aria-busy="true">
      <PageHeader title={title} intro={<span className="inline-block h-4 w-64 max-w-full animate-pulse rounded-button bg-sunken align-middle" />} />
      <div className="grid gap-6 md:grid-cols-2">
        <Shimmer className="h-72" />
        <Shimmer className="h-72" />
      </div>
    </div>
  );
}
