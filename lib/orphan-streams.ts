// Safety net: finds AI streams that are running while no camera in the app is switched on for them
// ("leftover" streams — e.g. a switch-on that failed halfway), stops them and raises a SYSTEM alert.
// Runs inside the scheduled health check (every 30 min), so a leftover can cost at most ~30 min.
// Server-side only.
import { prisma } from "@/lib/prisma";
import * as vdb from "@/lib/videodb";

export type Leftover = { id: string; name: string | null };

/** Stream IDs that cameras in the app are using right now (AI on or starting). */
async function activeStreamIds(): Promise<Set<string>> {
  const cams = await prisma.camera.findMany({
    where: { aiState: { in: ["on", "starting"] } },
    select: { videodbStreamId: true },
  });
  return new Set(cams.map((c) => c.videodbStreamId).filter((id): id is string => !!id));
}

/** Running streams that no switched-on camera owns. */
export async function findLeftoverStreams(): Promise<Leftover[]> {
  const [streams, active] = await Promise.all([vdb.listStreams(), activeStreamIds()]);
  return streams.filter((s) => s.status === "connected" && !active.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
}

/**
 * Stops the suspects that are STILL leftovers now. Call it a while after findLeftoverStreams
 * (the health check runs its camera checks in between, ≥ 10 s): a camera that was in the middle
 * of switching on has saved its stream by then, so its stream is never stopped by mistake.
 * Returns one line per stream it stopped.
 */
export async function stopLeftoverStreams(suspects: Leftover[]): Promise<string[]> {
  if (suspects.length === 0) return [];
  const active = await activeStreamIds();
  const stopped: string[] = [];

  for (const s of suspects) {
    if (active.has(s.id)) continue; // the camera finished switching on — not a leftover
    const now = await vdb.getStream(s.id).catch(() => null);
    if (now?.status !== "connected") continue; // already stopped

    try {
      await vdb.stopEverything(s.id);
    } catch (e) {
      stopped.push(`Could not stop leftover AI stream ${s.name ?? s.id}: ${(e as Error).message}`);
      continue;
    }

    const camera = await cameraFor(s);
    const line = `A leftover AI stream${camera ? ` for ${camera.name}` : ""} was running while the AI showed as off. It was stopped automatically to save credit.`;
    stopped.push(line);

    if (camera) {
      const at = new Date();
      await prisma.alert.create({
        data: { type: "SYSTEM", cameraId: camera.id, startTime: at, endTime: at, reason: line },
      });
    }
  }
  return stopped;
}

/** Which camera a stream belongs to: its saved stream, a past session, or the stream's name. */
async function cameraFor(s: Leftover) {
  const bySaved = await prisma.camera.findFirst({
    where: {
      OR: [{ videodbStreamId: s.id }, { streamSessions: { some: { videodbStreamId: s.id } } }],
    },
    select: { id: true, name: true },
  });
  if (bySaved) return bySaved;
  if (!s.name) return null;
  const cams = await prisma.camera.findMany({ select: { id: true, name: true, mediamtxPath: true } });
  const n = s.name.toLowerCase();
  return cams.find((c) => n === c.name.toLowerCase() || n.includes(c.mediamtxPath.toLowerCase())) ?? null;
}
