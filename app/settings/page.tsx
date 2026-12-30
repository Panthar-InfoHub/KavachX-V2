// Control Room: the master AI engine switch (Phase 6). Cameras set to "Follow Control Room" use it;
// a camera can also be set to Classic or New in My Cameras. Also: smart watching (how often the New engine looks).
import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { getSmartWatching } from "@/lib/smart-watching";
import { card, PageHeader, Shimmer, tag } from "../ui";
import { MasterSwitch } from "./master-switch";
import { SmartWatchingControls } from "./smart-watching";
import { tabTitle } from "../menu";

export const metadata = { title: tabTitle("/settings") };
// Moving switched-on cameras to the other engine can take a while.
export const maxDuration = 60;

export default function SettingsPage() {
  return (
    <div>
      <PageHeader href="/settings" intro="Choose which Kavach AI engine watches your cameras. Switched-on cameras move over by themselves." />
      <Suspense fallback={<Shimmer className="h-72" />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

async function SettingsContent() {
  await connection();
  const [master, smart, cameras] = await Promise.all([
    getMasterEngine(),
    getSmartWatching(),
    prisma.camera.findMany({ orderBy: [{ site: "asc" }, { channel: "asc" }] }),
  ]);

  return (
    <div className={`${card} divide-y divide-line px-5 sm:px-8`}>
      <section aria-labelledby="engine-title" className="grid gap-6 py-8 lg:grid-cols-[256px_1fr] lg:gap-12">
        <div>
          <h2 id="engine-title" className="text-lg text-fg">
            AI engine
          </h2>
          <p className="mt-2 text-sm text-muted">For every camera set to &ldquo;Follow Control Room&rdquo;.</p>
        </div>
        <MasterSwitch current={master} />
      </section>

      <section aria-labelledby="smart-title" className="grid gap-6 py-8 lg:grid-cols-[256px_1fr] lg:gap-12">
        <div>
          <h2 id="smart-title" className="text-lg text-fg">
            How often to look
          </h2>
          <p className="mt-2 text-sm text-muted">
            For every camera on the New engine. Looking less often costs less. The video is always recorded in full.
          </p>
        </div>
        <SmartWatchingControls current={smart} />
      </section>

      <section aria-labelledby="cameras-title" className="grid gap-6 py-8 lg:grid-cols-[256px_1fr] lg:gap-12">
        <div>
          <h2 id="cameras-title" className="text-lg text-fg">
            Cameras
          </h2>
          <p className="mt-2 text-sm text-muted">To change one camera, open its details in My Cameras.</p>
        </div>
        <ul className="divide-y divide-line">
          {cameras.map((c) => {
            const engine = effectiveEngine(c, master);
            return (
              <li key={c.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <span className="min-w-0 truncate text-sm capitalize text-fg">{c.name}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-subtle">
                    {c.aiEngine === "FOLLOW" ? "Follows Control Room" : "Set on camera"}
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
