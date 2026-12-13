import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { latestDescription } from "@/lib/videodb";
import { creditBalance, LOW_CREDIT_USD, MAX_ON_MINUTES } from "@/lib/camera-ai";
import { CameraControls } from "./camera-controls";
import { HealthRow } from "./health-row";

export const metadata = { title: "Cameras · Kavach X" };
// The On switch checks the VM and starts VideoDB — allow up to 60 s.
export const maxDuration = 60;

export default function CamerasPage() {
  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Cameras</h1>
        <p className="mt-1 text-sm text-slate-400">
          Switch each camera&apos;s AI on only when you need it. It costs about $1 per camera per
          hour and switches off automatically after {formatLimit(MAX_ON_MINUTES)}.
        </p>
      </div>
      <Suspense fallback={null}>
        <CreditBanner />
      </Suspense>
      <Suspense fallback={<LoadingCards />}>
        <CameraList />
      </Suspense>
    </div>
  );
}

async function CreditBanner() {
  await connection();
  const credit = await creditBalance();
  if (credit === null) return null;
  const low = credit < LOW_CREDIT_USD;
  return (
    <div
      className={`mb-6 rounded-xl border px-5 py-3 text-sm ${
        low
          ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
          : "border-white/10 bg-white/[0.03] text-slate-400"
      }`}
    >
      VideoDB credit: <span className="font-semibold text-white">${credit.toFixed(2)}</span>
      {low && " — running low. Top up before switching cameras on for long."}
      {!low && ` · about ${Math.floor(credit)} camera-hours left`}
    </div>
  );
}

async function CameraList() {
  await connection(); // always read fresh from the database
  const cameras = await prisma.camera.findMany({
    orderBy: [{ site: "asc" }, { channel: "asc" }],
    include: {
      streamSessions: { where: { offAt: null }, orderBy: { onAt: "desc" }, take: 1 },
      healthChecks: { orderBy: { checkedAt: "desc" }, take: 1 },
    },
  });

  if (cameras.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/10 p-10 text-center text-slate-400">
        No cameras yet.
      </div>
    );
  }

  // Latest AI description for cameras that are on.
  const latest = new Map<string, { text: string; at: Date } | null>();
  await Promise.all(
    cameras
      .filter((c) => c.aiState === "on" && c.videodbStreamId && c.videodbDescriptionId)
      .map(async (c) => {
        const d = await latestDescription(c.videodbStreamId!, c.videodbDescriptionId!, 120).catch(
          () => null
        );
        latest.set(c.id, d ? { text: d.text, at: new Date(d.end * 1000) } : null);
      })
  );

  const onCount = cameras.filter((c) => c.aiState === "on" || c.aiState === "starting").length;
  const sites = new Set(cameras.map((c) => c.site)).size;

  return (
    <>
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Stat label="Cameras" value={cameras.length} />
        <Stat label="Sites" value={sites} />
        <Stat label="AI on now" value={onCount} highlight={onCount > 0} />
      </div>

      <ul className="grid gap-5 md:grid-cols-2">
        {cameras.map((cam) => {
          const desc = latest.get(cam.id);
          return (
            <li
              key={cam.id}
              className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] transition-colors hover:border-white/20"
            >
              {/* Video area: latest AI description while on */}
              <div className="relative flex aspect-video items-center justify-center bg-gradient-to-br from-slate-800/60 to-slate-900 p-6">
                {cam.aiState === "on" && desc ? (
                  <div className="text-center">
                    <p className="text-sm leading-relaxed text-slate-200">&ldquo;{desc.text}&rdquo;</p>
                    <p className="mt-2 text-xs text-slate-500">
                      AI description ·{" "}
                      {desc.at.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-slate-500">
                    <CameraIcon />
                    <span className="text-xs">
                      {cam.aiState === "on"
                        ? "Waiting for the next AI description…"
                        : cam.aiState === "starting"
                          ? "Starting AI…"
                          : "Switch AI on to see what the camera sees"}
                    </span>
                  </div>
                )}
                <span className="absolute left-3 top-3 rounded bg-black/50 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                  CH {cam.channel}
                </span>
              </div>

              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-medium capitalize text-white">{cam.name}</h2>
                    <p className="mt-0.5 text-sm text-slate-400">{cam.site}</p>
                  </div>
                  <AiBadge state={cam.aiState} />
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Video path</dt>
                    <dd className="mt-0.5 font-mono text-xs text-slate-300">{cam.mediamtxPath}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">AI last on</dt>
                    <dd className="mt-0.5 text-xs text-slate-300">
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

                <CameraControls
                  cameraId={cam.id}
                  aiState={cam.aiState}
                  aiError={cam.aiError}
                  onAt={cam.streamSessions[0]?.onAt.toISOString() ?? null}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function formatLimit(minutes: number) {
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} hour${h === 1 ? "" : "s"}`;
}

function Stat({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${highlight ? "text-emerald-400" : "text-white"}`}>
        {value}
      </div>
    </div>
  );
}

const badge = {
  on: { text: "AI on", box: "bg-emerald-500/15 text-emerald-300", dot: "bg-emerald-400" },
  starting: { text: "Starting", box: "bg-amber-500/15 text-amber-300", dot: "bg-amber-400 animate-pulse" },
  error: { text: "Error", box: "bg-red-500/15 text-red-300", dot: "bg-red-400" },
  off: { text: "AI off", box: "bg-white/5 text-slate-400", dot: "bg-slate-500" },
} as const;

function AiBadge({ state }: { state: keyof typeof badge }) {
  const b = badge[state];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${b.box}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${b.dot}`} />
      {b.text}
    </span>
  );
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-8 w-8">
      <path d="M15 10l4.5-2.5v9L15 14M4 7h11v10H4z" strokeLinejoin="round" />
    </svg>
  );
}

function LoadingCards() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="h-80 animate-pulse rounded-xl border border-white/10 bg-white/[0.03]" />
      ))}
    </div>
  );
}
