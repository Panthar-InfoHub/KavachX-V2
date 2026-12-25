import { PageHeader, Shimmer } from "./ui";

// Shown the instant you open a page, while its data loads (used by each page's loading.tsx).
export function PageSkeleton({ title, wall = false }: { title: string; wall?: boolean }) {
  return (
    <div aria-busy="true">
      <PageHeader title={title} intro={<span className="inline-block h-4 w-64 max-w-full animate-pulse rounded-button bg-sunken align-middle" />} />
      {wall ? (
        <WallSkeleton />
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <Shimmer className="h-72" />
          <Shimmer className="h-72" />
        </div>
      )}
    </div>
  );
}

/** Placeholder for the wall of alert pictures. */
export function WallSkeleton() {
  return (
    <div aria-hidden className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Shimmer key={i} className="h-96" />
      ))}
    </div>
  );
}
