"use client";

// The last 24 hours on one camera: bars = most people in view each hour, marigold counts = alerts that hour.
import { useState } from "react";
import type { ActivityLane } from "@/lib/overview";

export function ActivityChart({ lane, max }: { lane: ActivityLane; max: number }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(2, Math.ceil(max / 2) * 2); // even, so the middle line is a whole number
  const cell = at === null ? null : lane.hours[at];

  return (
    <div onMouseLeave={() => setAt(null)}>
      <div className="grid grid-cols-[48px_minmax(0,1fr)]">
        <div className="relative h-52 text-xs text-subtle tabular">
          {[top, top / 2, 0].map((v) => (
            <span key={v} className="absolute right-3 -translate-y-1/2" style={{ top: `${(1 - v / top) * 100}%` }}>
              {v}
            </span>
          ))}
        </div>
        <div className="relative h-52">
          {[top, top / 2].map((v) => (
            <div key={v} aria-hidden className="absolute inset-x-0 h-px bg-line" style={{ top: `${(1 - v / top) * 100}%` }} />
          ))}
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-line-strong" />
          <div aria-hidden className="absolute inset-0 grid grid-cols-24">
            {lane.hours.map((h, i) => (
              <div
                key={h.from}
                onMouseEnter={() => setAt(i)}
                className={`flex items-end justify-center px-px sm:px-0.5 ${at === i ? "bg-accent-soft" : ""}`}
              >
                <div
                  className="w-full max-w-7 rounded-t-[6px] grow bg-chart"
                  style={{ animationDelay: `${i * 15}ms`, height: `${((h.peak ?? 0) / top) * 100}%` }}
                />
              </div>
            ))}
          </div>
          {cell && at !== null && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-1 w-44 rounded-inner bg-rail px-4 py-3 shadow-lift text-xs text-rail-muted"
              style={at < 12 ? { left: `calc(${((at + 1) / 24) * 100}% + 8px)` } : { right: `calc(${((24 - at) / 24) * 100}% + 8px)` }}
            >
              <p className="font-medium text-rail-fg tabular">
                {cell.from} to {cell.to}
              </p>
              <p className="mt-1">{cell.peak === null ? "No pictures read" : `Up to ${people(cell.peak)} in view`}</p>
              <p>{cell.alerts === 1 ? "1 alert" : `${cell.alerts} alerts`}</p>
            </div>
          )}
        </div>

        <span className="pt-2 text-xs text-muted">Alerts</span>
        <div aria-hidden className="grid h-8 grid-cols-24 items-center">
          {lane.hours.map((h, i) => (
            <div key={h.from} onMouseEnter={() => setAt(i)} className="flex h-8 items-center justify-center">
              {h.alerts > 0 && (
                <span className="flex h-2 w-2 items-center justify-center rounded-full bg-mark text-xs font-semibold text-on-mark tabular sm:h-5 sm:w-auto sm:min-w-5 sm:px-1">
                  <span className="hidden sm:inline">{h.alerts}</span>
                </span>
              )}
            </div>
          ))}
        </div>

        <span />
        <div aria-hidden className="grid grid-cols-24 text-xs text-subtle tabular">
          {lane.hours.map((h, i) => (
            <span key={h.from} className="flex justify-center whitespace-nowrap">
              {i % 6 === 0 ? h.from : ""}
            </span>
          ))}
        </div>
      </div>

      <details className="mt-4">
        <summary className="inline-flex cursor-pointer rounded-button text-xs text-muted hover:text-fg">Show as a table</summary>
        <table className="mt-3 w-full max-w-md text-left text-xs tabular">
          <thead className="text-muted">
            <tr>
              <th className="py-1 font-medium">Hour</th>
              <th className="py-1 font-medium">Most people in view</th>
              <th className="py-1 font-medium">Alerts</th>
            </tr>
          </thead>
          <tbody>
            {lane.hours.map((h) => (
              <tr key={h.from} className="border-t border-line">
                <td className="py-1">{h.from}</td>
                <td className="py-1">{h.peak ?? "No pictures read"}</td>
                <td className="py-1">{h.alerts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
