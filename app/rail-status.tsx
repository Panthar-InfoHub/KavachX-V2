// Live bits in the menu: how many alerts wait for a review, and how many cameras the AI is watching.
import { cache } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { currentProblems } from "@/lib/current-problems";
import { dot } from "./ui";

// Both menus (left and bottom) show these, so each is read once per page.
const toReview = cache(() => prisma.alert.count({ where: { type: "SOP", review: "unreviewed" } }).catch(() => 0));
const watching = cache(() =>
  Promise.all([
    getMasterEngine(),
    prisma.camera.findMany({ select: { aiEngine: true, isOn: true, aiState: true } }),
  ]).catch(() => null)
);

export async function ReviewCount() {
  await connection();
  const n = await toReview();
  if (n === 0) return null;
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-mark px-1.5 text-xs font-semibold text-on-mark tabular">
      {n}
      <span className="sr-only"> to review</span>
    </span>
  );
}

export async function WatchingNow() {
  await connection();
  const [data, problems] = await Promise.all([watching(), currentProblems().catch(() => [])]);
  if (!data) return <span className="text-xs text-rail-muted">Camera status unavailable</span>;
  const [master, cameras] = data;
  const on = cameras.filter((c) => (effectiveEngine(c, master) === "WATCHER" ? c.isOn : c.aiState === "on")).length;
  const broken = problems.reduce((n, p) => n + p.cameras.length, 0);
  if (broken > 0) {
    return (
      <Link href="/cameras" className="flex items-center gap-2 rounded-button text-xs font-medium text-rail-fg hover:underline">
        <TriangleAlert size={14} aria-hidden className="shrink-0 text-mark" />
        Problem on {broken} {broken === 1 ? "camera" : "cameras"}
      </Link>
    );
  }
  return (
    <span className="flex items-center gap-2 text-xs text-rail-muted">
      <span aria-hidden className={`h-2 w-2 rounded-full ${on > 0 ? "bg-mark" : dot.neutral}`} />
      AI on for {on} of {cameras.length} cameras
    </span>
  );
}
