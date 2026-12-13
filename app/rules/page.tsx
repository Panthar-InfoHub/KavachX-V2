import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { RuleForm } from "./rule-form";
import { RuleButtons } from "./rule-buttons";

export const metadata = { title: "Rules · Kavach X" };
export const maxDuration = 30;

export default function RulesPage() {
  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Rules</h1>
        <p className="mt-1 text-sm text-slate-400">
          Describe what should raise an alert, in plain English. Rules only run while that
          camera&apos;s AI is switched on.
        </p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border border-white/10 bg-white/[0.03]" />}>
        <RulesContent />
      </Suspense>
    </div>
  );
}

async function RulesContent() {
  await connection();
  const cameras = await prisma.camera.findMany({
    orderBy: [{ site: "asc" }, { channel: "asc" }],
    include: {
      rules: {
        where: { status: { not: "hidden" } },
        orderBy: { createdAt: "desc" },
        include: { _count: { select: { alerts: true } } },
      },
    },
  });

  return (
    <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
      <div>
        <RuleForm cameras={cameras.map((c) => ({ id: c.id, name: c.name }))} />
      </div>

      <div className="space-y-6">
        {cameras.map((cam) => {
          const live = cam.aiState === "on" || cam.aiState === "starting";
          return (
            <section key={cam.id}>
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-base font-medium capitalize text-white">{cam.name}</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] ${
                    live ? "bg-emerald-500/15 text-emerald-300" : "bg-white/5 text-slate-500"
                  }`}
                >
                  AI {live ? "on — rules running" : "off — rules waiting"}
                </span>
              </div>

              {cam.rules.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-500">
                  No rules for this camera yet.
                </p>
              ) : (
                <ul className="space-y-3">
                  {cam.rules.map((r) => (
                    <li key={r.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                r.status === "active" ? "bg-emerald-400" : "bg-slate-500"
                              }`}
                            />
                            <p className="text-sm font-medium text-white">{r.textAsTyped}</p>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {r.status === "active" ? "Active" : "Paused"} · cool-down {r.cooldownMinutes} min ·{" "}
                            {r._count.alerts} alert{r._count.alerts === 1 ? "" : "s"}
                          </p>
                        </div>
                        <RuleButtons ruleId={r.id} status={r.status === "active" ? "active" : "paused"} />
                      </div>
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-300">
                          Strict wording
                        </summary>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">{r.strictText}</p>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
