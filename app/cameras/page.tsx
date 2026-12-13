import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Cameras · Kavach X" };

export default function CamerasPage() {
  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          Cameras
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Your connected CCTV cameras. AI costs about $1 per camera per hour
          while it is on.
        </p>
      </div>
      <Suspense fallback={<LoadingCards />}>
        <CameraList />
      </Suspense>
    </div>
  );
}

async function CameraList() {
  await connection(); // always read fresh from the database
  const cameras = await prisma.camera.findMany({
    orderBy: [{ site: "asc" }, { channel: "asc" }],
  });

  if (cameras.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/10 p-10 text-center text-slate-400">
        No cameras yet.
      </div>
    );
  }

  const onCount = cameras.filter((c) => c.isOn).length;
  const sites = new Set(cameras.map((c) => c.site)).size;

  return (
    <>
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Stat label="Cameras" value={cameras.length} />
        <Stat label="Sites" value={sites} />
        <Stat label="AI on now" value={onCount} highlight={onCount > 0} />
      </div>

      <ul className="grid gap-5 md:grid-cols-2">
        {cameras.map((cam) => (
          <li
            key={cam.id}
            className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] transition-colors hover:border-white/20"
          >
            {/* Video area (live preview comes in a later phase) */}
            <div className="relative flex aspect-video items-center justify-center bg-gradient-to-br from-slate-800/60 to-slate-900">
              <div className="flex flex-col items-center gap-2 text-slate-500">
                <CameraIcon />
                <span className="text-xs">Preview coming soon</span>
              </div>
              <span className="absolute left-3 top-3 rounded bg-black/50 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                CH {cam.channel}
              </span>
            </div>

            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-medium capitalize text-white">
                    {cam.name}
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-400">{cam.site}</p>
                </div>
                <AiBadge on={cam.isOn} />
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/5 pt-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Video path</dt>
                  <dd className="mt-0.5 font-mono text-xs text-slate-300">
                    {cam.mediamtxPath}
                  </dd>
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
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Stat({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4">
      <div className="text-xs uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div
        className={`mt-1 text-2xl font-semibold ${
          highlight ? "text-emerald-400" : "text-white"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function AiBadge({ on }: { on: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        on
          ? "bg-emerald-500/15 text-emerald-300"
          : "bg-white/5 text-slate-400"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          on ? "bg-emerald-400" : "bg-slate-500"
        }`}
      />
      AI {on ? "on" : "off"}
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
        <div
          key={i}
          className="h-72 animate-pulse rounded-xl border border-white/10 bg-white/[0.03]"
        />
      ))}
    </div>
  );
}
