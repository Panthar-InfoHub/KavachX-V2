// Today: the first screen. A greeting with the latest alert playing, earlier alerts, and the last 24 hours.
import { cache, Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { connection } from "next/server";
import { BellRing, Play, Search as SearchIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { footageOf, footageSelect } from "@/lib/footage";
import { lastDay } from "@/lib/overview";
import { clock, dayLabel } from "@/lib/when";
import { button, card, EmptyState, Shimmer } from "../ui";
import { Footage } from "../footage";
import { SearchButton } from "../search/search-button";
import { AutoRefresh } from "../alerts/client-bits";
import { latestAlertId } from "@/lib/alerts";
import { ActivityChart } from "./activity-chart";
import { currentProblems } from "@/lib/current-problems";
import { Problem } from "../problem";
import { tabTitle } from "../menu";
import { BUSINESS } from "@/lib/report/business";

export const metadata = { title: tabTitle("/overview") };

export default function OverviewPage() {
  return (
    <div className="space-y-6 lg:space-y-8">
      <Suspense fallback={<LoadingNow />}>
        <Now />
      </Suspense>
      <Suspense fallback={null}>
        <Problems />
      </Suspense>
      <Suspense fallback={<Shimmer className="h-96" />}>
        <Activity />
      </Suspense>
    </div>
  );
}

// Read once per page, used in two places.
const lastDayNow = cache(() => lastDay(new Date()));
const recentAlerts = () =>
  prisma.alert.findMany({
    where: { type: "SOP", storedClipId: { not: null } },
    orderBy: { startTime: "desc" },
    take: 5,
    include: {
      camera: { select: { name: true } },
      rule: { select: { textAsTyped: true } },
      storedClip: { select: footageSelect },
    },
  });
type RecentAlert = Awaited<ReturnType<typeof recentAlerts>>[number];
const titleOf = (a: RecentAlert) => a.rule?.textAsTyped ?? "Rule alert";
const whenOf = (d: Date, now: Date) => `${dayLabel(d, now)} at ${clock(d)}`;

function greeting(now: Date) {
  const h = Number(clock(now).slice(0, 2));
  return h < 5 || h >= 17 ? "Good evening" : h < 12 ? "Good morning" : "Good afternoon";
}

/** The first thing you see: a greeting with what needs you, the finder, the latest alert playing and the ones before it. */
async function Now() {
  await connection();
  const now = new Date();
  const [alerts, newest, toReview, day] = await Promise.all([
    recentAlerts(),
    latestAlertId(),
    prisma.alert.count({ where: { type: "SOP", review: "unreviewed" } }),
    lastDayNow(),
  ]);
  const busiest = busiestHour(day);
  const [first, ...earlier] = alerts;

  return (
    <>
      <AutoRefresh latestId={newest} />
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
        <div className="max-w-2xl">
          <h1 className="text-2xl text-fg">
            {greeting(now)}, {BUSINESS.name}
          </h1>
          <p className="mt-2 text-sm text-pretty text-muted">
            {day.alerts === 0 ? "No alerts in the last 24 hours." : `${day.alerts === 1 ? "1 alert" : `${day.alerts} alerts`} in the last 24 hours.`}
            {busiest && ` The busiest time was ${busiest.from} to ${busiest.to}, with up to ${busiest.peak} people in view at once.`}
          </p>
        </div>
        {toReview > 0 && (
          <Link
            href="/alerts?review=unreviewed"
            className="inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-button bg-mark px-4 text-sm font-semibold text-on-mark transition duration-150 hover:opacity-90 active:scale-[0.98]"
          >
            <BellRing size={18} strokeWidth={2} aria-hidden />
            {toReview === 1 ? "1 alert to review" : `${toReview} alerts to review`}
          </Link>
        )}
      </header>

      <Form action="/search" role="search" className={`${card} flex gap-2 p-2 transition-colors focus-within:border-fg`}>
        <div className="relative min-w-0 flex-1">
          <SearchIcon size={20} aria-hidden className="pointer-events-none absolute left-3 top-3.5 text-subtle" />
          <input
            name="q"
            required
            autoComplete="off"
            aria-label="Describe the moment you want to find"
            placeholder="Find a moment: person with a helmet"
            className="h-12 w-full rounded-button bg-transparent pl-11 pr-2 text-sm text-fg placeholder:text-subtle focus-visible:outline-none sm:text-base"
          />
        </div>
        <SearchButton />
      </Form>

      {first ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
          <section aria-labelledby="latest" className={`${card} flex flex-col p-2`}>
            <Link href={`/clip?alert=${first.id}`} aria-label={`Play clip: ${titleOf(first)}`} className="group relative block overflow-hidden rounded-inner">
              <Footage footage={footageOf(first.storedClip, now)} alt="" play="loop" />
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="inline-flex size-16 items-center justify-center rounded-full bg-rail-fg text-rail shadow-lift transition-transform duration-200 group-hover:scale-110">
                  <Play size={24} aria-hidden className="translate-x-0.5 fill-current" />
                </span>
              </span>
            </Link>
            <div className="p-3 pt-5 sm:p-4 sm:pt-5">
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                <span aria-hidden className="size-2 rounded-full bg-mark" />
                Latest alert, {whenOf(first.startTime, now).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}
              </p>
              <h2 id="latest" className="mt-2 text-lg leading-snug text-fg first-letter:uppercase">
                {titleOf(first)}
              </h2>
            </div>
          </section>

          <section aria-labelledby="earlier" className={`${card} flex flex-col p-5 sm:p-6`}>
            <div className="flex items-center justify-between gap-4">
              <h2 id="earlier" className="text-lg text-fg">
                Earlier alerts
              </h2>
              <Link href="/alerts" className={button.small}>
                See all alerts
              </Link>
            </div>
            <ul className="mt-3 flex flex-1 flex-col justify-between">
              {earlier.map((a) => (
                <li key={a.id}>
                  <Link href={`/clip?alert=${a.id}`} className="-mx-2 flex items-center gap-4 rounded-inner p-2 transition-colors hover:bg-sunken">
                    <span className="w-28 shrink-0 sm:w-32 2xl:w-44">
                      <Footage footage={footageOf(a.storedClip, now)} alt="" className="rounded-button" />
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm font-medium text-fg first-letter:uppercase">{titleOf(a)}</span>
                      <span className="mt-1 block text-xs text-muted">
                        {whenOf(a.startTime, now)}, <span className="capitalize">{a.camera.name}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <EmptyState title="No alerts yet">
          Tell Kairos what to watch for, and the first alert will play here.{" "}
          <Link href="/rules" className="font-medium text-accent-text underline underline-offset-4">
            Create a watch rule
          </Link>
        </EmptyState>
      )}
    </>
  );
}

/** Only there when something is wrong. */
async function Problems() {
  await connection();
  const problems = await currentProblems().catch(() => []);
  if (problems.length === 0) return null;
  const now = new Date();
  return (
    <div className="space-y-4">
      {problems.map((p) => (
        <Problem key={p.code} code={p.code} cameras={p.cameras} lastDescriptionAt={p.lastDescriptionAt} now={now} />
      ))}
    </div>
  );
}

type Day = Awaited<ReturnType<typeof lastDay>>;
/** The hour with the most people in one picture, on any camera. */
const busiestHour = (day: Day) =>
  day.lanes.flatMap((l) => l.hours).reduce<Day["lanes"][number]["hours"][number] | null>((a, h) => ((h.peak ?? 0) > (a?.peak ?? 0) ? h : a), null);

async function Activity() {
  await connection();
  const day = await lastDayNow();
  const peak = busiestHour(day);

  return (
    <section aria-labelledby="activity" className={`${card} p-5 sm:p-8`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 id="activity" className="text-lg text-fg">
            Day at a glance
          </h2>
          <p className="mt-2 text-sm text-muted">
            {peak ? "People in view and alerts, hour by hour, over the last 24 hours." : "Nobody was seen in the last 24 hours."}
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
                  <span aria-hidden className="size-3 rounded-[4px] bg-chart" /> Most people in view each hour
                </span>
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-3 rounded-full bg-mark" /> Alerts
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
      <dd className="font-display text-xl font-semibold text-fg tabular">{value.toLocaleString("en-IN")}</dd>
    </div>
  );
}

function LoadingNow() {
  return (
    <div aria-busy="true" className="space-y-6 lg:space-y-8">
      <Shimmer className="h-16 max-w-xl" />
      <Shimmer className="h-16" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <Shimmer className="h-128" />
        <Shimmer className="h-128" />
      </div>
    </div>
  );
}
