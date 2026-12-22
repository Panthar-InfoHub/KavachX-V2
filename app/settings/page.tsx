// Settings: the master AI engine switch (Phase 6). Cameras set to "Follow Settings" use it;
// a camera can also be set to Classic or New on the Cameras page.
import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { card, PageHeader, Shimmer, tag } from "../ui";
import { MasterSwitch } from "./master-switch";

export const metadata = { title: "Settings · Kavach X" };
// Moving switched-on cameras to the other engine can take a while.
export const maxDuration = 60;

export default function SettingsPage() {
  return (
    <div>
      <PageHeader
        title="Settings"
        intro="Choose which Kavach AI engine watches your cameras. Switched-on cameras move over by themselves."
      />
      <Suspense fallback={<Shimmer className="h-72" />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

async function SettingsContent() {
  await connection();
  const [master, cameras] = await Promise.all([
    getMasterEngine(),
    prisma.camera.findMany({ orderBy: [{ site: "asc" }, { channel: "asc" }] }),
  ]);

  return (
    <div className="space-y-8">
      <section aria-labelledby="engine-title" className={`${card} p-4 sm:p-6`}>
        <h2 id="engine-title" className="text-lg text-fg">
          AI engine
        </h2>
        <p className="mb-6 mt-1 text-sm text-muted">For every camera set to &ldquo;Follow Settings&rdquo;.</p>
        <MasterSwitch current={master} />
      </section>

      <section aria-labelledby="cameras-title" className={`${card} p-4 sm:p-6`}>
        <h2 id="cameras-title" className="text-lg text-fg">
          Cameras
        </h2>
        <p className="mb-4 mt-1 text-sm text-muted">Change a single camera on the Cameras page.</p>
        <ul className="divide-y divide-line">
          {cameras.map((c) => {
            const engine = effectiveEngine(c, master);
            return (
              <li key={c.id} className="flex items-center justify-between gap-4 py-3">
                <span className="min-w-0 truncate text-sm capitalize text-fg">{c.name}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-subtle">
                    {c.aiEngine === "FOLLOW" ? "Follows Settings" : "Set on camera"}
                  </span>
                  <span className={engine === "WATCHER" ? tag.accent : tag.neutral}>
                    {engine === "WATCHER" ? "New" : "Classic"}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
