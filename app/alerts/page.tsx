import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { latestAlertId } from "@/lib/alerts";
import type { Prisma } from "@/lib/generated/prisma/client";
import { TriangleAlert } from "lucide-react";
import { footageOf, footageSelect } from "@/lib/footage";
import { clock, dayKey, dayLabel } from "@/lib/when";
import { EmptyState, PageHeader } from "../ui";
import { Footage } from "../footage";
import { WallSkeleton } from "../page-skeleton";
import { AlertCard, AutoRefresh, FilterSelect, Tab } from "./client-bits";

export const metadata = { title: "Alerts · Kavach X" };

type Search = { camera?: string; type?: string; review?: string };

export default function AlertsPage(props: PageProps<"/alerts">) {
  return (
    <div>
      <PageHeader
        title="Alerts"
        intro="What your rules and the camera health check caught, newest first. New alerts appear on their own."
      />
      <Suspense fallback={<WallSkeleton />}>
        <AlertsContent searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function AlertsContent({ searchParams }: { searchParams: PageProps<"/alerts">["searchParams"] }) {
  const sp = (await searchParams) as Search;

  // Camera + type narrow the tab counts too, so a count always matches its list.
  const scope: Prisma.AlertWhereInput = {};
  if (sp.camera) scope.cameraId = sp.camera;
  if (sp.type === "SOP" || sp.type === "SYSTEM") scope.type = sp.type;
  const where: Prisma.AlertWhereInput = { ...scope };
  if (sp.review === "unreviewed" || sp.review === "correct" || sp.review === "false_alarm") {
    where.review = sp.review;
    // Camera-health alerts have no verdict, so they are not "to review".
    if (!where.type) where.type = "SOP";
    else if (where.type === "SYSTEM") where.id = "none";
  }

  const [alerts, cameras, counts, newest] = await Promise.all([
    prisma.alert.findMany({
      where,
      orderBy: { receivedAt: "desc" },
      take: 50,
      include: { camera: { select: { name: true } }, rule: { select: { textAsTyped: true } }, storedClip: { select: footageSelect } },
    }),
    prisma.camera.findMany({ select: { id: true, name: true }, orderBy: { channel: "asc" } }),
    prisma.alert.groupBy({ by: ["review", "type"], where: scope, _count: { _all: true } }),
    latestAlertId(),
  ]);

  const count = (r: string) => counts.find((c) => c.review === r && c.type === "SOP")?._count._all ?? 0;
  const total = counts.reduce((n, c) => n + c._count._all, 0);

  const link = (change: Partial<Search>) => {
    const next = { ...sp, ...change };
    const q = new URLSearchParams(
      Object.entries(next).filter(([, v]) => v) as [string, string][]
    ).toString();
    return q ? `/alerts?${q}` : "/alerts";
  };

  const filtered = !!(sp.camera || sp.type || sp.review);
  const now = new Date();
  const days: { key: string; label: string; alerts: typeof alerts }[] = [];
  // Newest first by the time it happened, so every day appears once.
  for (const a of [...alerts].sort((x, y) => y.startTime.getTime() - x.startTime.getTime())) {
    const key = dayKey(a.startTime);
    if (days.at(-1)?.key !== key) days.push({ key, label: dayLabel(a.startTime, now), alerts: [] });
    days.at(-1)!.alerts.push(a);
  }

  return (
    <>
      <AutoRefresh latestId={newest} seconds={10} />
      <section
        aria-label="Filters"
        className="mb-8 flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6 md:border-b md:border-line"
      >
        {/* Phones: one switch as wide as the screen, all four choices always visible. Wider: a row of tabs. */}
        <div className="order-last flex gap-1 rounded-card bg-sunken p-1 md:order-first md:shrink-0 md:gap-6 md:rounded-none md:bg-transparent md:p-0">
          <Tab href={link({ review: undefined })} on={!sp.review} count={total}>All</Tab>
          <Tab href={link({ review: "unreviewed" })} on={sp.review === "unreviewed"} count={count("unreviewed")}>To review</Tab>
          <Tab href={link({ review: "correct" })} on={sp.review === "correct"} count={count("correct")}>Correct</Tab>
          <Tab href={link({ review: "false_alarm" })} on={sp.review === "false_alarm"} count={count("false_alarm")}>False alarms</Tab>
        </div>
        <div className="flex min-w-0 gap-2">
          <FilterSelect
            label="Camera"
            value={sp.camera ?? ""}
            options={[
              { value: "", label: "All cameras", href: link({ camera: undefined }) },
              ...cameras.map((c) => ({ value: c.id, label: c.name, href: link({ camera: c.id }) })),
            ]}
          />
          <FilterSelect
            label="Type"
            value={sp.type ?? ""}
            options={[
              { value: "", label: "All types", href: link({ type: undefined }) },
              { value: "SOP", label: "Rule alerts", href: link({ type: "SOP" }) },
              { value: "SYSTEM", label: "Camera health", href: link({ type: "SYSTEM" }) },
            ]}
          />
        </div>
      </section>

      {alerts.length === 0 ? (
        <EmptyState title={filtered ? "No alerts match these filters" : "No alerts yet"}>
          {filtered
            ? "Try another camera, type or review tab."
            : "Create a rule and switch a camera's AI on. Alerts will show up here."}
        </EmptyState>
      ) : (
        <div className="space-y-10">
          {days.map((d) => {
            const health = d.alerts.filter((a) => a.type === "SYSTEM");
            const rules = d.alerts.filter((a) => a.type === "SOP");
            return (
              <section key={d.key} aria-labelledby={`day-${d.key}`}>
                <h2 id={`day-${d.key}`} className="mb-4 text-lg text-fg">
                  {d.label}
                </h2>
                {health.length > 0 && (
                  <ul className="mb-6 space-y-2">
                    {health.map((a) => (
                      <li key={a.id} className="flex items-start gap-3 rounded-card bg-danger-soft p-4 text-sm">
                        <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-danger" />
                        <p className="min-w-0 text-fg">
                          <span className="font-medium capitalize">{a.camera.name}</span> had a problem at{" "}
                          <span className="tabular">{clock(a.startTime)}</span>.{" "}
                          <span className="text-muted">{a.reason}</span>
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {rules.length > 0 && (
                  <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {rules.map((a) => {
                      const title = a.rule?.textAsTyped ?? "Rule alert";
                      const picture = <Footage footage={footageOf(a.storedClip, now)} alt={`Play clip: ${title}`} />;
                      return (
                        <AlertCard
                          key={a.id}
                          alertId={a.id}
                          review={a.review}
                          picture={
                            a.clipUrl || a.storedClipId ? (
                              <Link href={`/clip?alert=${a.id}`} className="block focus-visible:-outline-offset-2">
                                {picture}
                              </Link>
                            ) : (
                              picture
                            )
                          }
                        >
                          <h3 className="font-sans text-base font-medium tracking-normal text-fg first-letter:uppercase">
                            {title}
                          </h3>
                          <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                            <span className="font-medium text-fg tabular">{clock(a.startTime)}</span>
                            <span className="capitalize">{a.camera.name}</span>
                            {a.confidence != null && (
                              <span className="tabular">{Math.round(a.confidence * 100)}% confidence</span>
                            )}
                          </p>
                          <p className="mt-3 line-clamp-3 text-sm text-muted" title={a.reason}>
                            {a.reason}
                          </p>
                        </AlertCard>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      {alerts.length === 50 && (
        <p className="mt-6 text-xs text-subtle">Showing the newest 50 alerts, so the last day here may be incomplete. Use the filters to narrow down.</p>
      )}
    </>
  );
}
