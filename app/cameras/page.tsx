import { Suspense } from "react";
import { connection } from "next/server";
import { Video } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { latestDescription } from "@/lib/videodb";
import { cachedCreditBalance, LOW_CREDIT_USD, MAX_ON_MINUTES } from "@/lib/camera-ai";
import { card, dot, EmptyState, PageHeader, Shimmer, tag } from "../ui";
import { CameraControls } from "./camera-controls";
import { RefreshCreditButton } from "./refresh-credit-button";
import { HealthRow } from "./health-row";
import { EngineSelect } from "./engine-select";
import { AutoRefresh } from "./auto-refresh";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { istToday } from "@/lib/worker";
import type { AiEngine, Camera } from "@/lib/generated/prisma/client";

export const metadata = { title: "Cameras · Kavach X" };
// The On switch checks the VM and starts the AI — allow up to 60 s.
export const maxDuration = 60;

export default function CamerasPage() {
  return (
    <div>
      <PageHeader
        title="Cameras"
        intro={
          <>
            Switch a camera&apos;s AI on only when you need it. On the classic engine it costs about $1 per
            camera per hour and switches off automatically after {formatLimit(MAX_ON_MINUTES)}; the new engine
            costs a few cents per hour and can stay on.
          </>
        }
      />
      <Suspense fallback={<LoadingCameras />}>
        <CameraList />
      </Suspense>
    </div>
  );
}

async function CameraList() {
  await connection(); // always read fresh from the database
  const [master, cameras, totals] = await Promise.all([
    getMasterEngine(),
    prisma.camera.findMany({
      orderBy: [{ site: "asc" }, { channel: "asc" }],
      relationLoadStrategy: "join",
      include: {
        streamSessions: { where: { offAt: null }, orderBy: { onAt: "desc" }, take: 1 },
        healthChecks: { orderBy: { checkedAt: "desc" }, take: 1 },
        descriptions: { orderBy: { capturedAt: "desc" }, take: 1 },
        aiUsage: { where: { date: istToday() }, take: 1 },
      },
    }),
    // New engine, all days: total cost and time watched per camera.
    prisma.aiUsage.groupBy({ by: ["cameraId"], _sum: { estCostUsd: true, secondsOn: true } }),
  ]);
  const totalOf = new Map(totals.map((t) => [t.cameraId, { costUsd: t._sum.estCostUsd ?? 0, seconds: t._sum.secondsOn ?? 0 }]));
  const { now, view } = buildView(cameras, master);
  const onCount = view.filter((v) => v.state === "on" || v.state === "starting").length;
  const classicOn = view.filter((v) => v.engine === "VIDEODB" && (v.state === "on" || v.state === "starting")).length;
  const newest = cameras
    .flatMap((c) => c.descriptions)
    .reduce<{ id: string; capturedAt: Date } | null>((a, d) => (!a || d.capturedAt > a.capturedAt ? d : a), null);
  const sites = new Set(cameras.map((c) => c.site)).size;

  return (
    <>
      <AutoRefresh latestId={newest?.id ?? null} classicOn={classicOn > 0} />
      {/* One summary strip: credit first (it decides whether you can switch on), then counts. */}
      <section aria-label="Summary" className={`${card} mb-8 grid grid-cols-2 sm:grid-cols-4`}>
        <div className="col-span-2 border-b border-line p-4 sm:col-span-1 sm:border-b-0 sm:border-r">
          <Suspense fallback={<SummaryItem label="AI credit" value="…" />}>
            <CreditItem />
          </Suspense>
        </div>
        <div className="border-r border-line p-4">
          <SummaryItem label="Cameras" value={String(cameras.length)} />
        </div>
        <div className="p-4 sm:border-r sm:border-line">
          <SummaryItem label="Sites" value={String(sites)} />
        </div>
        <div className="col-span-2 border-t border-line p-4 sm:col-span-1 sm:border-t-0">
          <SummaryItem
            label="AI on now"
            value={String(onCount)}
            hint={classicOn > 0 ? "Using AI credit" : onCount > 0 ? "New engine — cents per hour" : "No cost right now"}
          />
        </div>
      </section>

      {cameras.length === 0 ? (
        <EmptyState title="No cameras yet">Cameras appear here once they are added to the database.</EmptyState>
      ) : (
        <ul className="grid gap-6 md:grid-cols-2">
          {view.map(({ cam, engine, state }) => (
            <li key={cam.id} className={`${card} flex flex-col overflow-hidden`}>
              {/* What the camera sees, as told by the AI */}
              <div className="relative flex aspect-video flex-col justify-end bg-sunken p-4 sm:p-6">
                <span className={`${tag.neutral} absolute left-4 top-4 bg-surface tabular`}>CH {cam.channel}</span>
                {engine === "WATCHER" ? (
                  cam.isOn && cam.descriptions[0] && now - cam.descriptions[0].capturedAt.getTime() < 10 * 60_000 ? (
                    <SavedDescription text={cam.descriptions[0].text} at={cam.descriptions[0].capturedAt} />
                  ) : (
                    <Placeholder
                      text={cam.isOn ? "Waiting for the first AI description…" : "Switch the AI on to see what this camera sees."}
                    />
                  )
                ) : cam.aiState === "on" && cam.videodbStreamId && cam.videodbDescriptionId ? (
                  // Loads on its own, so the cards show without waiting for the AI service.
                  <Suspense fallback={<Placeholder text="Waiting for the next AI description…" />}>
                    <LatestDescription streamId={cam.videodbStreamId} descriptionId={cam.videodbDescriptionId} />
                  </Suspense>
                ) : (
                  <Placeholder
                    text={
                      cam.aiState === "on"
                        ? "Waiting for the next AI description…"
                        : cam.aiState === "starting"
                          ? "Starting the AI…"
                          : "Switch the AI on to see what this camera sees."
                    }
                  />
                )}
              </div>

              <div className="flex flex-1 flex-col p-4 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-lg capitalize text-fg">{cam.name}</h2>
                    <p className="mt-1 text-sm text-subtle">{cam.site}</p>
                  </div>
                  <AiTag state={state} />
                </div>

                <EngineSelect cameraId={cam.id} choice={cam.aiEngine} master={master} />

                <dl className="mt-6 grid grid-cols-2 gap-4">
                  <div className="min-w-0">
                    <dt className="text-xs text-subtle">Video path</dt>
                    <dd className="mt-1 truncate text-sm text-muted">{cam.mediamtxPath}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-subtle">AI last on</dt>
                    <dd className="mt-1 text-sm text-muted tabular">
                      {cam.lastOnAt
                        ? cam.lastOnAt.toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "Never"}
                    </dd>
                  </div>
                </dl>

                <HealthRow
                  cameraId={cam.id}
                  status={cam.healthChecks[0]?.status ?? null}
                  checkedAt={cam.healthChecks[0]?.checkedAt.toISOString() ?? null}
                  note={cam.healthChecks[0]?.note ?? null}
                />

                <div className="mt-auto">
                  <CameraControls
                    cameraId={cam.id}
                    engine={engine}
                    aiState={engine === "VIDEODB" ? cam.aiState : state}
                    aiError={cam.aiError}
                    onAt={cam.streamSessions[0]?.onAt.toISOString() ?? null}
                    today={
                      engine === "WATCHER"
                        ? {
                            pictures: cam.aiUsage[0]?.aiCalls ?? 0,
                            skipped: cam.aiUsage[0]?.framesSkipped ?? 0,
                            costUsd: cam.aiUsage[0]?.estCostUsd ?? 0,
                            totalCostUsd: totalOf.get(cam.id)?.costUsd ?? 0,
                            totalSeconds: totalOf.get(cam.id)?.seconds ?? 0,
                          }
                        : null
                    }
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

async function CreditItem() {
  const credit = await cachedCreditBalance(); // remembered ~1 min; the refresh button fetches it fresh
  if (credit === null) {
    return <SummaryItem label="AI credit" value="—" hint="Could not read the balance" action={<RefreshCreditButton />} />;
  }
  const low = credit < LOW_CREDIT_USD;
  return (
    <SummaryItem
      label="AI credit"
      value={`$${credit.toFixed(2)}`}
      hint={
        low ? (
          <span className="text-warning">Running low — top up before long sessions</span>
        ) : (
          `About ${Math.floor(credit)} camera-hours left`
        )
      }
      action={<RefreshCreditButton />}
    />
  );
}

function SummaryItem(props: { label: string; value: string; hint?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs text-subtle">{props.label}</p>
        <p className="mt-1 font-display text-xl text-fg tabular">{props.value}</p>
        {props.hint && <p className="mt-1 text-xs text-subtle">{props.hint}</p>}
      </div>
      {props.action}
    </div>
  );
}

async function LatestDescription({ streamId, descriptionId }: { streamId: string; descriptionId: string }) {
  const d = await latestDescription(streamId, descriptionId, 120).catch(() => null);
  if (!d) return <Placeholder text="Waiting for the next AI description…" />;
  return (
    <figure>
      <blockquote className="text-base text-fg">{d.text}</blockquote>
      <figcaption className="mt-2 text-xs text-subtle tabular">
        AI description · {new Date(d.end * 1000).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}
      </figcaption>
    </figure>
  );
}

/** New engine: no live call needed, the latest description is already in our database. */
function SavedDescription({ text, at }: { text: string; at: Date }) {
  return (
    <figure>
      <blockquote className="text-base text-fg">{text}</blockquote>
      <figcaption className="mt-2 text-xs text-subtle tabular">
        AI description · {at.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}
      </figcaption>
    </figure>
  );
}

function Placeholder({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 text-subtle">
      <Video size={16} aria-hidden />
      <span className="text-sm">{text}</span>
    </div>
  );
}

/** Each camera's engine and the state to show (read once per request, after connection()). */
function buildView<C extends Camera>(cameras: C[], master: AiEngine) {
  const now = Date.now();
  const view = cameras.map((c) => {
    const engine = effectiveEngine(c, master);
    const seenRecently = !!c.watcherLastSeenAt && now - c.watcherLastSeenAt.getTime() < WATCHER_SILENT_MS;
    // The new engine has no "starting" state of its own: On + not reporting yet = starting.
    const state: keyof typeof aiLook =
      engine === "VIDEODB" ? c.aiState : c.isOn ? (seenRecently ? "on" : "starting") : "off";
    return { cam: c, engine, state };
  });
  return { now, view };
}

/** New engine: no report from the watcher for this long = not running. */
const WATCHER_SILENT_MS = 2 * 60_000;

function formatLimit(minutes: number) {
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} hour${h === 1 ? "" : "s"}`;
}

const aiLook = {
  on: { text: "AI on", tag: tag.success, dot: dot.success },
  starting: { text: "Starting", tag: tag.warning, dot: `${dot.warning} animate-pulse` },
  error: { text: "Error", tag: tag.danger, dot: dot.danger },
  off: { text: "AI off", tag: tag.neutral, dot: dot.neutral },
} as const;

function AiTag({ state }: { state: keyof typeof aiLook }) {
  const l = aiLook[state];
  return (
    <span className={`${l.tag} shrink-0`}>
      <span aria-hidden className={`h-2 w-2 rounded-full ${l.dot}`} />
      {l.text}
    </span>
  );
}

function LoadingCameras() {
  return (
    <div aria-busy="true">
      <Shimmer className="mb-8 h-24" />
      <div className="grid gap-6 md:grid-cols-2">
        <Shimmer className="h-96" />
        <Shimmer className="h-96" />
      </div>
    </div>
  );
}
