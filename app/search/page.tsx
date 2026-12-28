import { Fragment, Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { cacheLife } from "next/cache";
import { ChevronLeft, ChevronRight, Loader2, Play, Search as SearchIcon } from "lucide-react";
import { clock, dayLabel } from "@/lib/when";
import { button, card, EmptyState, ErrorNote, field, fieldBase, label, PageHeader, Shimmer, tag } from "../ui";
import { SearchButton } from "./search-button";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { runSearch, type Hit, type SearchResult } from "@/lib/search";
import { tabTitle } from "../menu";

export const metadata = { title: tabTitle("/search") };
export const maxDuration = 30;

const PAGE_SIZE = 10;
/** How long the video itself is kept (hours); the notes stay longer. Same as on the clip page. */
const RECORDING_HOURS = Number(process.env.RECORDING_HOURS) || 48;
const MATCH = {
  clear: { name: "Clear match", style: tag.success },
  possible: { name: "Possible match", style: tag.warning },
  similar: { name: "Similar", style: tag.neutral },
};

const examples = [
  "person standing at the reception desk",
  "someone walking up the stairs",
  "more than three people at the desk",
  "woman working with papers",
  "man in a yellow sweater",
  "reception is empty",
];

type Search = { q?: string; camera?: string; date?: string; from?: string; to?: string; page?: string };

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div>
      <PageHeader href="/search" />
      <Suspense fallback={<div aria-hidden className={`${card} h-64`} />}>
        <SearchContent searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function SearchContent({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  await connection();
  const sp = (await searchParams) as Search;
  const q = (sp.q ?? "").trim();
  const cameras = await prisma.camera.findMany({ select: { id: true, name: true }, orderBy: { channel: "asc" } });

  return (
    <>
      {/* GET form: the search lives in the address, so results can be shared or reloaded.
          next/form moves to the results without reloading the whole site.
          The form itself is never re-created (a key on it left the old, still-"Searching…" form on screen
          next to the new one); each field gets a key instead, so it shows the new value after navigation. */}
      <Form action="/search" role="search" className={`${card} p-4 sm:p-6`}>
        <label htmlFor="q" className="sr-only">
          What are you looking for?
        </label>
        <div className="flex gap-3">
          <div className="relative min-w-0 flex-1">
            <SearchIcon size={16} aria-hidden className="pointer-events-none absolute left-4 top-4 text-subtle" />
            <input
              key={`q:${q}`}
              id="q"
              name="q"
              defaultValue={q}
              autoComplete="off"
              placeholder="e.g. person standing at the reception desk"
              className={`h-12 ${fieldBase} pl-12 sm:text-base`}
              autoFocus
            />
          </div>
          <SearchButton />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div>
            <label htmlFor="camera" className={label}>Camera</label>
            <select key={`camera:${sp.camera ?? ""}`} id="camera" name="camera" defaultValue={sp.camera ?? ""} className={`${field} capitalize`}>
              <option value="">All cameras</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="date" className={label}>Date (IST)</label>
            <input key={`date:${sp.date ?? ""}`} id="date" type="date" name="date" defaultValue={sp.date ?? ""} className={field} />
          </div>
          <div>
            <label htmlFor="from" className={label}>From</label>
            <input key={`from:${sp.from ?? ""}`} id="from" type="time" name="from" defaultValue={sp.from ?? ""} className={field} />
          </div>
          <div>
            <label htmlFor="to" className={label}>To</label>
            <input key={`to:${sp.to ?? ""}`} id="to" type="time" name="to" defaultValue={sp.to ?? ""} className={field} />
          </div>
        </div>

        {!q && (
          <div className="mt-6 border-t border-line pt-6">
            <h2 className="font-sans text-sm font-medium tracking-normal text-fg">Try one of these</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {examples.map((ex) => (
                <li key={ex}>
                  <Link
                    href={`/search?q=${encodeURIComponent(ex)}`}
                    className="inline-flex min-h-10 items-center rounded-full bg-sunken px-4 py-2 text-sm text-fg transition-colors hover:bg-primary hover:text-on-primary"
                  >
                    {ex}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Form>

      {q ? (
        <Suspense
          key={JSON.stringify({ ...sp, page: undefined })}
          fallback={
            <div aria-busy="true" className="mt-8 space-y-3">
              <p role="status" className="flex items-center gap-2 text-sm text-muted">
                <Loader2 size={16} aria-hidden className="animate-spin" /> Looking through your moments…
              </p>
              <Shimmer className="h-96" />
            </div>
          }
        >
          <Results sp={sp} q={q} />
        </Suspense>
      ) : null}
    </>
  );
}

/**
 * The same search is remembered for 1 minute, so Next/Previous page and going back
 * don't ask the AI service again (~2 s each time).
 */
async function cachedSearch(
  q: string,
  cameraId: string | null,
  fromIso: string | null,
  toIso: string | null
): Promise<SearchResult & { error: string | null }> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 120 });
  try {
    const result = await runSearch({
      q,
      cameraId: cameraId ?? undefined,
      from: fromIso ? new Date(fromIso) : undefined,
      to: toIso ? new Date(toIso) : undefined,
    });
    return { ...result, error: null };
  } catch (e) {
    // Returned, not thrown: an error thrown out of a cached function loses its message on the live site.
    return { hits: [], checked: true, more: false, error: (e as Error).message };
  }
}

async function Results({ sp, q }: { sp: Search; q: string }) {
  const { from, to } = timeRange(sp.date, sp.from, sp.to);

  const { hits, checked, more, error } = await cachedSearch(
    q,
    sp.camera || null,
    from?.toISOString() ?? null,
    to?.toISOString() ?? null
  );
  if (error) {
    return (
      <div className="mt-8">
        <ErrorNote>The moments could not be searched: {error}</ErrorNote>
      </div>
    );
  }

  const page = Math.max(1, Number(sp.page) || 1);
  const pages = Math.max(1, Math.ceil(hits.length / PAGE_SIZE));
  const shown = hits.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const pageLink = (n: number) => {
    const params = new URLSearchParams(
      Object.entries({ ...sp, page: String(n) }).filter(([, v]) => v) as [string, string][]
    );
    return `/search?${params.toString()}`;
  };

  const now = new Date();

  if (hits.length === 0) {
    return (
      <div className="mt-8">
        <EmptyState title="No matching moments">Try other words, or widen the time range.</EmptyState>
      </div>
    );
  }

  return (
    <section aria-label="Results" className="mt-8">
      <p className="mb-4 text-sm text-muted">{summary(hits, checked, more)}</p>
      <ol className={`${card} divide-y divide-line overflow-hidden`}>
        {shown.map((h, i) => {
          const at = new Date((h.bestAt ?? h.start) * 1000);
          // The first similar moment on a page starts the "similar" part.
          const divider = h.match === "similar" && shown[i - 1]?.match !== "similar" && hits[0].match !== "similar";
          // The classic engine keeps its own video; ours is gone after two days (10 minutes of margin).
          const kept = h.kind === "videodb" || +at > +now - (RECORDING_HOURS * 60 - 10) * 60_000;
          return (
            <Fragment key={`${h.streamId}-${h.start}`}>
              {divider && (
                <li className="bg-sunken px-4 py-4 sm:px-6">
                  <h2 className="font-sans text-sm font-medium tracking-normal text-fg">Similar moments</h2>
                  <p className="mt-1 text-xs text-muted">These don&apos;t say exactly what you typed.</p>
                </li>
              )}
              <li
                className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-8 sm:p-6"
              >
                <div className="min-w-0 max-w-3xl">
                  <p className="font-display text-lg font-semibold text-fg tabular">
                    {dayLabel(at, now)} at {clock(at)}
                  </p>
                  <p className="mb-3 mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
                    {checked && <span className={MATCH[h.match].style}>{MATCH[h.match].name}</span>}
                    <span className="capitalize">{h.cameraName}</span>
                  </p>
                  <p className="text-base text-fg">{h.text}</p>
                </div>
                {kept ? (
                  <Link
                    href={
                      h.kind === "watcher"
                        ? // Around the best-matching picture (the clip page adds 5 s each side). Starts early:
                          // notes from before 28 Dec 2026, 02:03 are stamped about 10 s late.
                          `/clip?cam=${h.cameraId}&start=${Math.floor((h.bestAt ?? h.start) - 20)}&end=${Math.ceil((h.bestAt ?? h.start) + 10)}`
                        : `/clip?stream=${h.streamId}&start=${Math.floor(h.start)}&end=${Math.ceil(h.end)}`
                    }
                    className={`${button.small} shrink-0 self-start`}
                  >
                    <Play size={12} aria-hidden /> Play clip
                  </Link>
                ) : (
                  <span className="shrink-0 text-xs text-subtle">Clip no longer kept</span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-2">
          {page > 1 ? (
            <Link href={pageLink(page - 1)} className={button.small}>
              <ChevronLeft size={16} aria-hidden /> Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-xs text-subtle tabular">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={pageLink(page + 1)} className={button.small}>
              Next <ChevronRight size={16} aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </section>
  );
}

/** One line above the list: how many really match. */
function summary(hits: Hit[], checked: boolean, more: boolean) {
  if (!checked) return "The matches could not be checked just now. These are the most similar moments; try again in a minute.";
  const clear = hits.filter((h) => h.match === "clear").length;
  const possible = hits.filter((h) => h.match === "possible").length;
  if (!clear && !possible) return "No moment shows exactly this. These are the most similar ones.";
  const parts = [clear && `${clear} clear match${clear === 1 ? "" : "es"}`, possible && `${possible} possible match${possible === 1 ? "" : "es"}`];
  return `${parts.filter(Boolean).join(" and ")}, best first.${more ? " There may be more: choose a date to see everything for that day." : ""}`;
}

/** Date + times typed in IST → a time window. No date = any day. */
function timeRange(date?: string, from?: string, to?: string) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { from: null, to: null };
  const t = (v: string | undefined, fallback: string) => (v && /^\d{2}:\d{2}$/.test(v) ? v : fallback);
  return {
    from: new Date(`${date}T${t(from, "00:00")}:00+05:30`),
    to: new Date(`${date}T${t(to, "23:59")}:59+05:30`),
  };
}
