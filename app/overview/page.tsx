// Overview: the first screen. Latest alert as real footage, recent alerts, and the last 24 hours.
import { Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { connection } from "next/server";
import { Play, Search as SearchIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { footageOf, footageSelect } from "@/lib/footage";
import { lastDay } from "@/lib/overview";
import { clock, dayLabel } from "@/lib/when";
import { card, EmptyState, fieldBase, PageHeader, Shimmer } from "../ui";
import { Footage } from "../footage";
import { SearchButton } from "../search/search-button";
import { AutoRefresh } from "../alerts/client-bits";
import { latestAlertId } from "@/lib/alerts";
import { ActivityChart } from "./activity-chart";
import { currentProblems } from "@/lib/current-problems";
import { Problem } from "../problem";

export const metadata = { title: "Overview · Kavach X" };

export default function OverviewPage() {
  return (
    <div>
      <PageHeader title="Overview" intro="What your cameras caught, and how busy they have been." />
      <Suspense fallback={null}>
        <Problems />
      </Suspense>
      <Form action="/search" role="search" className="mb-6 flex gap-3">
        <div className="relative min-w-0 flex-1">
          <SearchIcon size={16} aria-hidden className="pointer-events-none absolute left-4 top-4 text-subtle" />
          <input
            name="q"
            required
            autoComplete="off"
            aria-label="Search your cameras"
            placeholder="e.g. person with a helmet"
            className={`h-12 ${fieldBase} pl-12 sm:text-base`}
          />
        </div>
        <SearchButton />
      </Form>
      <Suspense fallback={<LoadingFootage />}>
        <LatestAlerts />
      </Suspense>
      <Suspense fallback={<Shimmer className="mt-6 h-80" />}>
        <Activity />
      </Suspense>
    </div>
  );
}

/** Only there when something is wrong. */
async function Problems() {
  await connection();
  const problems = await currentProblems().catch(() => []);
  if (problems.length === 0) return null;
  const now = new Date();
  return (
    <div className="mb-6 space-y-4">
      {problems.map((p) => (
        <Problem key={p.code} code={p.code} cameras={p.cameras} lastDescriptionAt={p.lastDescriptionAt} now={now} />
      ))}
    </div>
  );
}

async function LatestAlerts() {
  await connection();
  const [alerts, newest] = await Promise.all([
    prisma.alert.findMany({
      where: { type: "SOP", storedClipId: { not: null } },
      orderBy: { startTime: "desc" },
      take: 5,
      include: {
        camera: { select: { name: true } },
        rule: { select: { textAsTyped: true } },
        storedClip: { select: footageSelect },
      },
    }),
    latestAlertId(),
  ]);
  if (alerts.length === 0) {
    return (
      <EmptyState title="No alerts yet">
        Create a rule and switch a camera&apos;s AI on. The first alert will play here.
      </EmptyState>
    );
  }
  const now = new Date();
  const [first, ...rest] = alerts;
  const when = (d: Date) => `${dayLabel(d, now)} at ${clock(d)}`;
  const titleOf = (a: (typeof alerts)[number]) => a.rule?.textAsTyped ?? "Rule alert";

  return (
    <>
      <AutoRefresh latestId={newest} />
      <section
        aria-labelledby="latest"
        className="grid overflow-hidden rounded-card bg-rail text-rail-fg md:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]"
      >
        <Footage footage={footageOf(first.storedClip, now)} alt={`${titleOf(first)}, ${first.camera.name}`} play="loop" fill />
        <div className="flex flex-col p-6 lg:p-8">
          <p className="flex items-center gap-2 text-sm text-rail-muted">
            <span aria-hidden className="h-2 w-2 rounded-full bg-mark" />
            Latest alert, {when(first.startTime).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}
          </p>
          <h2 id="latest" className="mt-4 text-xl first-letter:uppercase lg:text-2xl">
            {titleOf(first)}
          </h2>
          <p className="mt-4 text-base text-rail-muted">{first.reason}</p>
          <p className="mt-4 text-sm text-rail-muted">
            Seen by <span className="font-medium capitalize text-rail-fg">{first.camera.name}</span>
          </p>
          <div className="mt-auto flex flex-wrap gap-3 pt-6">
            <Link
              href={`/clip?alert=${first.id}`}
              className="inline-flex h-10 items-center gap-2 rounded-button bg-rail-fg px-4 text-sm font-medium text-rail transition-opacity hover:opacity-90"
            >
              <Play size={16} aria-hidden /> Play clip
            </Link>
            <Link
              href="/alerts"
              className="inline-flex h-10 items-center rounded-button border border-rail-line px-4 text-sm font-medium transition-colors hover:bg-rail-raised"
            >
              See all alerts
            </Link>
          </div>
        </div>
      </section>

      {rest.length > 0 && (
        <section aria-label="Earlier alerts" className="mt-6">
          <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {rest.map((a) => (
              <li key={a.id}>
                <Link href={`/clip?alert=${a.id}`} className="block rounded-card">
                  <Footage footage={footageOf(a.storedClip, now)} alt="" className="rounded-card" />
                  <p className="mt-2 line-clamp-2 text-sm font-medium text-fg first-letter:uppercase">{titleOf(a)}</p>
                  <p className="mt-1 text-xs text-muted">{when(a.startTime)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

async function Activity() {
  await connection();
  const day = await lastDay(new Date());
  const all = day.lanes.flatMap((l) => l.hours.map((h) => ({ ...h, camera: l.camera })));
  const peak = all.reduce<(typeof all)[number] | null>((a, h) => ((h.peak ?? 0) > (a?.peak ?? 0) ? h : a), null);

  return (
    <section aria-labelledby="activity" className={`${card} mt-6 p-4 sm:p-6`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 id="activity" className="text-lg text-fg">
            Last 24 hours
          </h2>
          <p className="mt-2 text-sm text-muted">
            {peak
              ? `Busiest between ${peak.from} and ${peak.to}, with up to ${peak.peak} people in view at once.`
              : "Nobody was seen in this time."}
          </p>
        </div>
        <dl className="flex gap-8">
          <Figure name="Alerts" value={day.alerts} />
          <Figure name="Pictures read by AI" value={day.pictures} />
        </dl>
      </div>

      {day.lanes.length === 0 ? (
        <p className="mt-6 text-sm text-muted">
          No camera had its AI on.{" "}
          <Link href="/cameras" className="font-medium text-accent-text underline underline-offset-4">
            Switch one on
          </Link>
        </p>
      ) : (
        <div className="mt-6 space-y-8">
          {day.lanes.map((l) => (
            <div key={l.cameraId}>
              <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-muted">
                <h3 className="font-sans text-sm font-medium capitalize text-fg">{l.camera}</h3>
                <span className="flex items-center gap-2">
                  <span aria-hidden className="h-2 w-2 bg-chart" /> Most people in view each hour
                </span>
                <span className="flex items-center gap-2">
                  <span aria-hidden className="h-2 w-2 rounded-full bg-mark" /> Alerts
                </span>
              </div>
              <ActivityChart lane={l} max={peak?.peak ?? 0} />
            </div>
          ))}
        </div>
      )}
      {day.lanes.length > 0 && day.quiet.length > 0 && (
        <p className="mt-4 border-t border-line pt-4 text-xs text-muted">
          <span className="capitalize">{day.quiet.join(", ")}</span>: nothing recorded by the AI in this time.
        </p>
      )}
    </section>
  );
}

function Figure({ name, value }: { name: string; value: number }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted">{name}</dt>
      <dd className="font-display text-xl font-bold text-fg tabular">{value.toLocaleString("en-IN")}</dd>
    </div>
  );
}

function LoadingFootage() {
  return (
    <div aria-busy="true">
      <div aria-hidden className="h-96 animate-pulse rounded-card bg-rail" />
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Shimmer key={i} className="h-40" />
        ))}
      </div>
    </div>
  );
}
