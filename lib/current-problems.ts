// What is wrong right now on the switched-on new-engine cameras. One database trip, read once per request.
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { effectiveEngine, getMasterEngine } from "@/lib/engine";
import { cameraProblem, type ProblemCode } from "@/lib/problems";

export interface CurrentProblem {
  code: ProblemCode;
  cameras: string[];
  /** Last time the AI described something on any of these cameras. */
  lastDescriptionAt: Date | null;
}

export const currentProblems = cache(async (): Promise<CurrentProblem[]> => {
  const [master, cameras] = await Promise.all([
    getMasterEngine(),
    prisma.camera.findMany({
      where: { isOn: true },
      orderBy: { name: "asc" },
      relationLoadStrategy: "join",
      select: {
        name: true,
        aiEngine: true,
        isOn: true,
        lastOnAt: true,
        watcherLastSeenAt: true,
        aiError: true,
        descriptions: { orderBy: { capturedAt: "desc" }, take: 1, select: { capturedAt: true } },
        healthChecks: {
          orderBy: { checkedAt: "desc" },
          take: 1,
          select: { checkedAt: true, videoLive: true, note: true },
        },
      },
    }),
  ]);
  // The same problem on several cameras is one message.
  const found = new Map<ProblemCode, CurrentProblem>();
  for (const c of cameras) {
    if (effectiveEngine(c, master) !== "WATCHER") continue;
    const last = c.descriptions[0]?.capturedAt ?? null;
    const code = cameraProblem(c, last, c.healthChecks[0] ?? null);
    if (!code) continue;
    const p = found.get(code) ?? { code, cameras: [], lastDescriptionAt: null };
    p.cameras.push(c.name);
    if (last && (!p.lastDescriptionAt || last > p.lastDescriptionAt)) p.lastDescriptionAt = last;
    found.set(code, p);
  }
  return [...found.values()];
});

/** Changes when a problem comes or goes (the Cameras page compares it). */
export const problemKey = (list: CurrentProblem[]) => list.map((p) => `${p.code}:${p.cameras.join("+")}`).join(",");
