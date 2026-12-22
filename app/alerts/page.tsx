import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { latestAlertId } from "@/lib/alerts";
import type { Prisma } from "@/lib/generated/prisma/client";
import { Play } from "lucide-react";
import { button, card, dot, EmptyState, PageHeader, Shimmer, tag } from "../ui";
import { AlertCard, AutoRefresh, Chip } from "./client-bits";

export const metadata = { title: "Alerts · Kavach X" };

type Search = { camera?: string; type?: string; review?: string };

export default function AlertsPage(props: PageProps<"/alerts">) {
  return (
    <div>
      <PageHeader
        title="Alerts"
        intro="Alerts from your rules and from the health check, newest first. New alerts appear on their own."
      />
      <Suspense fallback={<Shimmer className="h-64" />}>
        <AlertsContent searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function AlertsContent({ searchParams }: { searchParams: PageProps<"/alerts">["searchParams"] }) {
  const sp = (await searchParams) as Search;

  const where: Prisma.AlertWhereInput = {};
  if (sp.camera) where.cameraId = sp.camera;
  if (sp.type === "SOP" || sp.type === "SYSTEM") where.type = sp.type;
  if (sp.review === "unreviewed" || sp.review === "correct" || sp.review === "false_alarm") {
    where.review = sp.review;
  }

  const [alerts, cameras, counts, newest] = await Promise.all([
    prisma.alert.findMany({
      where,
      orderBy: { receivedAt: "desc" },
      take: 50,
      include: { camera: { select: { name: true } }, rule: { select: { textAsTyped: true } } },
    }),
    prisma.camera.findMany({ select: { id: true, name: true }, orderBy: { channel: "asc" } }),
    prisma.alert.groupBy({ by: ["review"], _count: { _all: true } }),
    latestAlertId(),
  ]);

  const count = (r: string) => counts.find((c) => c.review === r)?._count._all ?? 0;
  const total = counts.reduce((n, c) => n + c._count._all, 0);

  const link = (change: Partial<Search>) => {
    const next = { ...sp, ...change };
    const q = new URLSearchParams(
      Object.entries(next).filter(([, v]) => v) as [string, string][]
    ).toString();
    return q ? `/alerts?${q}` : "/alerts";
  };

  return (
    <>
      <AutoRefresh latestId={newest} seconds={10} />
      {/* One summary strip; numbers use status colours only as small dots. */}
      <section aria-label="Summary" className={`${card} mb-8 grid grid-cols-2 sm:grid-cols-4`}>
        <Stat label="Total" value={total} className="border-b border-r border-line sm:border-b-0" />
        <Stat label="To review" value={count("unreviewed")} dotClass={dot.warning} className="border-b border-line sm:border-b-0 sm:border-r" />
        <Stat label="Correct" value={count("correct")} dotClass={dot.success} className="border-r border-line" />
        <Stat label="False alarms" value={count("false_alarm")} dotClass={dot.danger} />
      </section>

      <section aria-label="Filters" className="mb-8 space-y-3">
        <FilterRow label="Camera">
          <Chip href={link({ camera: undefined })} on={!sp.camera}>All cameras</Chip>
          {cameras.map((c) => (
            <Chip key={c.id} href={link({ camera: c.id })} on={sp.camera === c.id}>
              <span className="capitalize">{c.name}</span>
            </Chip>
          ))}
        </FilterRow>
        <FilterRow label="Type">
          <Chip href={link({ type: undefined })} on={!sp.type}>All types</Chip>
          <Chip href={link({ type: "SOP" })} on={sp.type === "SOP"}>Rule alerts</Chip>
          <Chip href={link({ type: "SYSTEM" })} on={sp.type === "SYSTEM"}>System</Chip>
        </FilterRow>
        <FilterRow label="Review">
          <Chip href={link({ review: undefined })} on={!sp.review}>Any</Chip>
          <Chip href={link({ review: "unreviewed" })} on={sp.review === "unreviewed"}>To review</Chip>
          <Chip href={link({ review: "correct" })} on={sp.review === "correct"}>Correct</Chip>
          <Chip href={link({ review: "false_alarm" })} on={sp.review === "false_alarm"}>False alarm</Chip>
        </FilterRow>
      </section>

      {alerts.length === 0 ? (
        <EmptyState title={total === 0 ? "No alerts yet" : "No alerts match these filters"}>
          {total === 0
            ? "Create a rule and switch a camera's AI on — alerts will show up here."
            : "Try another camera, type or review filter."}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {alerts.map((a) => (
            <AlertCard
              key={a.id}
              alertId={a.id}
              review={a.review}
              sop={a.type === "SOP"}
              typeBadge={
                a.type === "SYSTEM" ? (
                  <span className={tag.danger}>System</span>
                ) : (
                  <span className="flex gap-1">
                    <span className={tag.neutral}>Rule</span>
                    {a.source === "WATCHER" && <span className={tag.accent}>New engine</span>}
                  </span>
                )
              }
              title={a.rule?.textAsTyped ?? "Camera health problem"}
              aside={
                (a.clipUrl || a.storedClipId) && (
                  <Link href={`/clip?alert=${a.id}`} className={`${button.small} shrink-0`}>
                    <Play size={12} aria-hidden /> Play clip
                  </Link>
                )
              }
            >
              <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-subtle">
                <span className="capitalize">{a.camera.name}</span>
                <span aria-hidden>·</span>
                <span className="tabular">
                  {a.startTime.toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    dateStyle: "medium",
                    timeStyle: "medium",
                  })}
                </span>
                {a.confidence != null && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="tabular">{Math.round(a.confidence * 100)}% confidence</span>
                  </>
                )}
              </p>
              <p className="mt-2 text-sm text-muted">{a.reason}</p>
            </AlertCard>
          ))}
        </ul>
      )}
      {alerts.length === 50 && (
        <p className="mt-6 text-xs text-subtle">Showing the newest 50. Use the filters to narrow down.</p>
      )}
    </>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <p className="w-16 shrink-0 text-xs text-subtle">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Stat(props: { label: string; value: number; dotClass?: string; className?: string }) {
  return (
    <div className={`p-4 ${props.className ?? ""}`}>
      <p className="flex items-center gap-2 text-xs text-subtle">
        {props.dotClass && <span aria-hidden className={`h-2 w-2 rounded-full ${props.dotClass}`} />}
        {props.label}
      </p>
      <p className="mt-1 font-display text-xl text-fg tabular">{props.value}</p>
    </div>
  );
}
