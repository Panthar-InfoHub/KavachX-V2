import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { AutoRefresh, ReviewButtons } from "./client-bits";

export const metadata = { title: "Alerts · Kavach X" };

type Search = { camera?: string; type?: string; review?: string };

export default function AlertsPage(props: PageProps<"/alerts">) {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Alerts</h1>
        <p className="mt-1 text-sm text-slate-400">
          Alerts from your rules and from the health check, newest first. This page updates every 5 seconds.
        </p>
      </div>
      <AutoRefresh seconds={5} />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border border-white/10 bg-white/[0.03]" />}>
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

  const [alerts, cameras, counts] = await Promise.all([
    prisma.alert.findMany({
      where,
      orderBy: { receivedAt: "desc" },
      take: 50,
      include: { camera: { select: { name: true } }, rule: { select: { textAsTyped: true } } },
    }),
    prisma.camera.findMany({ select: { id: true, name: true }, orderBy: { channel: "asc" } }),
    prisma.alert.groupBy({ by: ["review"], _count: { _all: true } }),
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
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Total" value={total} />
        <Stat label="To review" value={count("unreviewed")} tone="amber" />
        <Stat label="Correct" value={count("correct")} tone="green" />
        <Stat label="False alarms" value={count("false_alarm")} tone="red" />
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2 text-xs">
        <Chip href={link({ camera: undefined })} on={!sp.camera}>All cameras</Chip>
        {cameras.map((c) => (
          <Chip key={c.id} href={link({ camera: c.id })} on={sp.camera === c.id}>
            <span className="capitalize">{c.name}</span>
          </Chip>
        ))}
        <span className="mx-2 h-4 w-px bg-white/10" />
        <Chip href={link({ type: undefined })} on={!sp.type}>All types</Chip>
        <Chip href={link({ type: "SOP" })} on={sp.type === "SOP"}>Rule alerts</Chip>
        <Chip href={link({ type: "SYSTEM" })} on={sp.type === "SYSTEM"}>System</Chip>
        <span className="mx-2 h-4 w-px bg-white/10" />
        <Chip href={link({ review: undefined })} on={!sp.review}>Any review</Chip>
        <Chip href={link({ review: "unreviewed" })} on={sp.review === "unreviewed"}>To review</Chip>
        <Chip href={link({ review: "correct" })} on={sp.review === "correct"}>Correct</Chip>
        <Chip href={link({ review: "false_alarm" })} on={sp.review === "false_alarm"}>False alarm</Chip>
      </div>

      {alerts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-16 text-center text-sm text-slate-500">
          No alerts yet. Create a rule and switch a camera&apos;s AI on.
        </div>
      ) : (
        <ul className="space-y-3">
          {alerts.map((a) => (
            <li key={a.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {a.type === "SYSTEM" ? (
                      <span className="rounded bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-300">
                        SYSTEM
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                        RULE
                      </span>
                    )}
                    <span className="text-sm font-medium text-white">
                      {a.rule?.textAsTyped ?? "Camera health problem"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    <span className="capitalize">{a.camera.name}</span> ·{" "}
                    {a.startTime.toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      dateStyle: "medium",
                      timeStyle: "medium",
                    })}
                    {a.confidence != null && <> · confidence {Math.round(a.confidence * 100)}%</>}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">{a.reason}</p>
                </div>
                {a.clipUrl && (
                  <a
                    href={a.clipUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                  >
                    ▶ Play clip
                  </a>
                )}
              </div>
              {a.type === "SOP" && (
                <div className="mt-3 border-t border-white/5 pt-3">
                  <ReviewButtons alertId={a.id} review={a.review} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {alerts.length === 50 && (
        <p className="mt-4 text-center text-xs text-slate-500">Showing the newest 50. Use the filters to narrow down.</p>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "amber" | "green" | "red" }) {
  const color =
    tone === "amber" ? "text-amber-300" : tone === "green" ? "text-emerald-300" : tone === "red" ? "text-red-300" : "text-white";
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${color}`}>{value}</div>
    </div>
  );
}

function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`rounded-full border px-3 py-1 ${
        on ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" : "border-white/10 text-slate-400 hover:bg-white/5"
      }`}
    >
      {children}
    </Link>
  );
}
