import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { ChevronRight } from "lucide-react";
import { card, dot, EmptyState, PageHeader, Shimmer, tag } from "../ui";
import { RuleForm } from "./rule-form";
import { RuleButtons } from "./rule-buttons";

export const metadata = { title: "Rules · Kavach X" };
export const maxDuration = 30;

export default function RulesPage() {
  return (
    <div>
      <PageHeader
        title="Rules"
        intro={
          <>
            Describe what should raise an alert, in plain English. Rules only run while that camera&apos;s
            AI is switched on.
          </>
        }
      />
      <Suspense fallback={<Shimmer className="h-72" />}>
        <RulesContent />
      </Suspense>
    </div>
  );
}

async function RulesContent() {
  await connection();
  const [master, cameras] = await Promise.all([
    getMasterEngine(),
    prisma.camera.findMany({
      orderBy: [{ site: "asc" }, { channel: "asc" }],
      include: {
        rules: {
          where: { status: { not: "hidden" } },
          orderBy: { createdAt: "desc" },
          include: { _count: { select: { alerts: true } } },
        },
      },
    }),
  ]);

  return (
    <div className="grid gap-8 lg:grid-cols-[384px_1fr] lg:items-start">
      <div className="lg:sticky lg:top-24">
        <RuleForm cameras={cameras.map((c) => ({ id: c.id, name: c.name }))} />
      </div>

      <div className="space-y-8">
        {cameras.map((cam) => {
          const live =
            effectiveEngine(cam, master) === "WATCHER" ? cam.isOn : cam.aiState === "on" || cam.aiState === "starting";
          return (
            <section key={cam.id} aria-labelledby={`cam-${cam.id}`}>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <h2 id={`cam-${cam.id}`} className="text-lg capitalize text-fg">
                  {cam.name}
                </h2>
                <span className={live ? tag.success : tag.neutral}>
                  <span aria-hidden className={`h-2 w-2 rounded-full ${live ? dot.success : dot.neutral}`} />
                  {live ? "AI on — rules running" : "AI off — rules waiting"}
                </span>
              </div>

              {cam.rules.length === 0 ? (
                <EmptyState title="No rules for this camera yet">Use the form to create the first one.</EmptyState>
              ) : (
                <ul className="space-y-3">
                  {cam.rules.map((r) => (
                    <li key={r.id} className={`${card} p-4`}>
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-base font-medium text-fg">{r.textAsTyped}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-subtle">
                            <span className="inline-flex items-center gap-1">
                              <span
                                aria-hidden
                                className={`h-2 w-2 rounded-full ${r.status === "active" ? dot.success : dot.neutral}`}
                              />
                              {r.status === "active" ? "Active" : "Paused"}
                            </span>
                            <span aria-hidden>·</span>
                            <span>cool-down {r.cooldownMinutes} min</span>
                            <span aria-hidden>·</span>
                            <span className="tabular">
                              {r._count.alerts} alert{r._count.alerts === 1 ? "" : "s"}
                            </span>
                          </p>
                        </div>
                        <RuleButtons ruleId={r.id} status={r.status === "active" ? "active" : "paused"} />
                      </div>
                      <details className="group mt-4">
                        <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-button text-xs text-subtle hover:text-fg">
                          <ChevronRight size={12} aria-hidden className="transition-transform group-open:rotate-90" />
                          Strict wording sent to the AI
                        </summary>
                        <p className="mt-2 rounded-button bg-sunken p-3 text-xs text-muted">{r.strictText}</p>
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
