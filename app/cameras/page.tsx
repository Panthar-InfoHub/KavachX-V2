import { Suspense } from "react";
import { connection } from "next/server";
import { ChevronRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { latestDescription } from "@/lib/videodb";
import { cachedCreditBalance, LOW_CREDIT_USD, MAX_ON_MINUTES } from "@/lib/camera-ai";
import { footageOf, footageSelect } from "@/lib/footage";
import { clock, dateTime } from "@/lib/when";
import { card, dot, EmptyState, PageHeader, Shimmer } from "../ui";
import { Footage } from "../footage";
import { CameraControls } from "./camera-controls";
import { RefreshCreditButton } from "./refresh-credit-button";
import { HealthRow } from "./health-row";
import { EngineSelect } from "./engine-select";
import { AutoRefresh } from "./auto-refresh";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { istToday } from "@/lib/worker";
import { cameraProblem, PROBLEMS, WATCHER_SILENT_MS } from "@/lib/problems";
import { currentProblems, problemKey } from "@/lib/current-problems";
import { Problem } from "../problem";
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
            See what the AI sees, and switch it on or off. The new engine costs a few cents per hour; the classic
            engine costs about $1 per hour and switches off after {formatLimit(MAX_ON_MINUTES)}.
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
  const [master, cameras, totals, problems] = await Promise.all([
    getMasterEngine(),
    prisma.camera.findMany({
      orderBy: [{ site: "asc" }, { channel: "asc" }],
      relationLoadStrategy: "join",
      include: {
        streamSessions: { where: { offAt: null }, orderBy: { onAt: "desc" }, take: 1 },
        healthChecks: { orderBy: { checkedAt: "desc" }, take: 1 },
        descriptions: { orderBy: { capturedAt: "desc" }, take: 1 },
        aiUsage: { where: { date: istToday() }, take: 1 },
        // Newest saved clip: the picture on the card.
        alerts: {
          where: { storedClipId: { not: null } },
          orderBy: { startTime: "desc" },
          take: 1,
          select: { startTime: true, storedClip: { select: footageSelect } },
        },
      },
    }),
    // New engine, all days: total cost and time watched per camera.
    prisma.aiUsage.groupBy({ by: ["cameraId"], _sum: { estCostUsd: true, secondsOn: true } }),
    currentProblems(),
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
      <AutoRefresh latestId={newest?.id ?? null} problems={problemKey(problems)} classicOn={classicOn > 0} />
      {/* One line: how many are watching, and the credit (it decides whether classic can switch on). */}
      <section aria-label="Summary" className={`${card} mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-3 text-sm sm:px-6`}>
        <p className="text-muted">
          AI on for{" "}
          <span className="font-medium text-fg tabular">
            {onCount} of {cameras.length}
          </span>{" "}
          cameras at {sites} {sites === 1 ? "site" : "sites"}
        </p>
        <Suspense fallback={<p className="text-subtle">AI credit…</p>}>
          <Credit />
        </Suspense>
      </section>

      {cameras.length === 0 ? (
        <EmptyState title="No cameras yet">Cameras appear here once they are added to the database.</EmptyState>
      ) : (
        <ul className="space-y-6">
          {view.map(({ cam, engine, state, problem, health }) => (
            <li key={cam.id} className={`${card} overflow-hidden md:grid md:grid-cols-[minmax(0,9fr)_minmax(0,11fr)]`}>
              <figure className="relative bg-rail md:flex md:flex-col">
                <div className="md:flex-1">
                  <Footage
                    fill
                    footage={footageOf(cam.alerts[0]?.storedClip)}
                    alt={`Picture from ${cam.name}`}
                    empty="A picture appears here after this camera's first alert"
                  />
                </div>
                {cam.alerts[0] && (
                  <figcaption className="px-4 py-3 text-xs text-rail-muted">
                    From the last alert, {dateTime(cam.alerts[0].startTime)}
                  </figcaption>
                )}
              </figure>
              <div className="flex min-w-0 flex-col p-4 sm:p-6">
              <CameraControls
                cameraId={cam.id}
                engine={engine}
                aiState={engine === "VIDEODB" ? cam.aiState : state}
                aiError={cam.aiError}
                onAt={cam.streamSessions[0]?.onAt.toISOString() ?? null}
                today={
                  engine === "WATCHER"
                    ? {
                        costUsd: cam.aiUsage[0]?.estCostUsd ?? 0,
                        totalCostUsd: totalOf.get(cam.id)?.costUsd ?? 0,
                        totalSeconds: totalOf.get(cam.id)?.seconds ?? 0,
                      }
                    : null
                }
                heading={
                  <div className="min-w-0">
                    <h2 className="text-lg capitalize text-fg">{cam.name}</h2>
                    <p className="mt-1 text-xs text-subtle">
                      Channel {cam.channel}, {cam.site}
                    </p>
                  </div>
                }
                status={<AiStatus state={problem && PROBLEMS[problem].severity === "failed" ? "error" : state} />}
              >
                {/* What the camera sees, as told by the AI: the main thing on the card. */}
                <div className="mt-6">
                  {problem ? (
                    <Problem code={problem} lastDescriptionAt={cam.descriptions[0]?.capturedAt} now={new Date(now)} />
                  ) : (
                    <Scene cam={cam} engine={engine} now={now} />
                  )}
                </div>
              </CameraControls>

              <div className="mt-auto pt-6">
                <div className="border-t border-line pt-4">
                <HealthRow
                  cameraId={cam.id}
                  status={health.status}
                  checkedAt={health.checkedAt?.toISOString() ?? null}
                  note={health.note}
                />
                </div>
              </div>

              {/* Set once, rarely needed: kept out of the way. */}
              <details className="group mt-4 border-t border-line pt-4">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-button text-xs text-muted hover:text-fg">
                  <ChevronRight size={12} aria-hidden className="transition-transform group-open:rotate-90" />
                  Camera details
                </summary>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <EngineSelect cameraId={cam.id} choice={cam.aiEngine} master={master} />
                  <Detail name="AI last on">{cam.lastOnAt ? dateTime(cam.lastOnAt) : "Never"}</Detail>
                  <Detail name="Video path">{cam.mediamtxPath}</Detail>
                  {engine === "WATCHER" && (
                    <Detail name="Pictures today">
                      {cam.aiUsage[0]?.aiCalls ?? 0} read, {cam.aiUsage[0]?.framesSkipped ?? 0} skipped (no change)
                    </Detail>
                  )}
                </div>
              </details>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

async function Credit() {
  const credit = await cachedCreditBalance(); // remembered ~1 min; the refresh button fetches it fresh
  const low = credit !== null && credit < LOW_CREDIT_USD;
  return (
    <div className="flex items-center gap-2">
      <p className="text-muted">
        AI credit{" "}
        {credit === null ? (
          "could not be read"
        ) : (
          <>
            <span className="font-medium text-fg tabular">${credit.toFixed(2)}</span>
            {low ? (
              <span className="text-warning">, running low. Top up before using the classic engine.</span>
            ) : (
              `, about ${Math.floor(credit)} classic camera-hours`
            )}
          </>
        )}
      </p>
      <RefreshCreditButton />
    </div>
  );
}

type SceneCamera = Camera & { descriptions: { text: string; capturedAt: Date }[] };

function Scene({ cam, engine, now }: { cam: SceneCamera; engine: AiEngine; now: number }) {
  if (engine === "WATCHER") {
    // No live call needed: the latest description is already in our database.
    const last = cam.descriptions[0];
    if (!cam.isOn) return <Quiet>Switch the AI on to see what this camera sees.</Quiet>;
    if (!last) return <Quiet>Waiting for the first AI description…</Quiet>;
    if (now - last.capturedAt.getTime() >= 10 * 60_000) {
      return <Quiet>No new description since {clock(last.capturedAt)}. Unchanged pictures are skipped.</Quiet>;
    }
    return <Seen text={last.text} at={last.capturedAt} />;
  }
  if (cam.aiState === "starting") return <Quiet>Starting the AI…</Quiet>;
  if (cam.aiState !== "on") return <Quiet>Switch the AI on to see what this camera sees.</Quiet>;
  const waiting = <Quiet>Waiting for the next AI description…</Quiet>;
  if (!cam.videodbStreamId || !cam.videodbDescriptionId) return waiting;
  return (
    // Loads on its own, so the cards show without waiting for the AI service.
    <Suspense fallback={waiting}>
      <LiveDescription streamId={cam.videodbStreamId} descriptionId={cam.videodbDescriptionId} />
    </Suspense>
  );
}

async function LiveDescription({ streamId, descriptionId }: { streamId: string; descriptionId: string }) {
  const d = await latestDescription(streamId, descriptionId, 120).catch(() => null);
  if (!d) return <Quiet>Waiting for the next AI description…</Quiet>;
  return <Seen text={d.text} at={new Date(d.end * 1000)} />;
}

function Seen({ text, at }: { text: string; at: Date }) {
  return (
    <>
      <p className="text-base text-fg">{text}</p>
      <p className="mt-2 text-xs text-muted tabular">Seen by the AI at {clock(at)}</p>
    </>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}

function Detail({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 text-xs">
      <p className="font-medium text-muted">{name}</p>
      <p className="mt-2 break-words text-sm text-fg tabular">{children}</p>
    </div>
  );
}

/** Each camera's engine and the state to show (read once per request, after connection()). */
type ViewCamera = Camera & {
  descriptions: { capturedAt: Date }[];
  healthChecks: { status: "healthy" | "warning" | "failed"; checkedAt: Date; videoLive: boolean; note: string | null }[];
};

function buildView<C extends ViewCamera>(cameras: C[], master: AiEngine) {
  const now = Date.now();
  const view = cameras.map((c) => {
    const engine = effectiveEngine(c, master);
    const seenRecently = !!c.watcherLastSeenAt && now - c.watcherLastSeenAt.getTime() < WATCHER_SILENT_MS;
    // The new engine has no "starting" state of its own: On + not reporting yet = starting.
    const state: keyof typeof aiLook =
      engine === "VIDEODB" ? c.aiState : c.isOn ? (seenRecently ? "on" : "starting") : "off";
    const check = c.healthChecks[0] ?? null;
    const last = c.descriptions[0]?.capturedAt ?? null;
    const problem = engine === "WATCHER" ? cameraProblem(c, last, check, now) : null;
    // The check runs every 30 min. A problem known now, or a description newer than the check, says more.
    const recovered = engine === "WATCHER" && c.isOn && !problem && !!check && !!last && last > check.checkedAt;
    const health = {
      status: problem ? PROBLEMS[problem].severity : recovered ? ("healthy" as const) : (check?.status ?? null),
      checkedAt: recovered ? last : (check?.checkedAt ?? null),
      note: problem || recovered ? null : (check?.note ?? null), // the problem is explained on the card
    };
    return { cam: c, engine, state, problem, health };
  });
  // Cameras the AI is watching come first.
  const rank = (v: (typeof view)[number]) => (v.state === "off" ? 1 : 0);
  view.sort((a, b) => rank(a) - rank(b));
  return { now, view };
}

function formatLimit(minutes: number) {
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} hour${h === 1 ? "" : "s"}`;
}

const aiLook = {
  on: { text: "AI on", color: "text-success", dot: dot.success },
  starting: { text: "Starting", color: "text-warning", dot: `${dot.warning} animate-pulse` },
  error: { text: "Error", color: "text-danger", dot: dot.danger },
  off: { text: "AI off", color: "text-muted", dot: dot.neutral },
} as const;

function AiStatus({ state }: { state: keyof typeof aiLook }) {
  const l = aiLook[state];
  return (
    <span className={`inline-flex items-center gap-2 text-xs font-medium ${l.color}`}>
      <span aria-hidden className={`h-2 w-2 rounded-full ${l.dot}`} />
      {l.text}
    </span>
  );
}

function LoadingCameras() {
  return (
    <div aria-busy="true">
      <Shimmer className="mb-8 h-12" />
      <div className="space-y-6">
        <Shimmer className="h-96" />
        <Shimmer className="h-96" />
      </div>
    </div>
  );
}
