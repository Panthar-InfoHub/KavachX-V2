// Engine-aware On/Off and engine changes (Phase 6). Server-side only.
//   Classic (VIDEODB): the existing flow in lib/camera-ai.ts (credit check, VideoDB stream, sessions).
//   New (WATCHER):     On/Off only sets Camera.isOn; the watcher on the VM picks it up within 60 s.
//                      No VideoDB calls and no credit check.
// Changing an engine (one camera or the master switch) hands a switched-on camera over: it is switched
// off on the old engine first, then on with the new one, so both are never paid at once.
import { prisma } from "@/lib/prisma";
import { switchOn, switchOff, VIDEO_CHECK_GAP_MS, type Result } from "@/lib/camera-ai";
import { checkVideoLive } from "@/lib/vm-status";
import { effectiveEngine, getMasterEngine, setMasterEngine } from "@/lib/engine";
import type { AiEngine, Camera, CameraEngine } from "@/lib/generated/prisma/client";

/** Is the camera's AI running on this engine? */
function runningOn(cam: Camera, engine: AiEngine): boolean {
  return engine === "VIDEODB" ? cam.aiState === "on" || cam.aiState === "starting" : cam.isOn;
}

export async function cameraOn(cameraId: string): Promise<Result> {
  const [cam, master] = await Promise.all([
    prisma.camera.findUniqueOrThrow({ where: { id: cameraId } }),
    getMasterEngine(),
  ]);
  if (effectiveEngine(cam, master) === "VIDEODB") return switchOn(cam.id);

  const video = await checkVideoLive(cam.mediamtxPath, VIDEO_CHECK_GAP_MS);
  if (!video.live) return { ok: false, error: video.note ?? "Camera video is not live" };
  await prisma.camera.update({
    where: { id: cam.id },
    data: { isOn: true, lastOnAt: new Date(), aiError: null },
  });
  return { ok: true, message: "On — the first AI description arrives within about a minute." };
}

export async function cameraOff(cameraId: string): Promise<Result> {
  const [cam, master] = await Promise.all([
    prisma.camera.findUniqueOrThrow({ where: { id: cameraId } }),
    getMasterEngine(),
  ]);
  // A classic stream still running (whatever the engine now) is always stopped: it costs money.
  if (runningOn(cam, "VIDEODB")) return switchOff(cam.id);
  if (effectiveEngine(cam, master) === "WATCHER" || cam.isOn) {
    await prisma.camera.update({ where: { id: cam.id }, data: { isOn: false } });
  }
  return { ok: true };
}

/** Moves one camera from one engine to another, keeping it on if it was on. */
async function handOver(cam: Camera, from: AiEngine, to: AiEngine): Promise<string | null> {
  if (from === to || !runningOn(cam, from)) return null;
  const off = await cameraOff(cam.id);
  if (!off.ok) return `${cam.name}: ${off.error}`;
  const on = await cameraOn(cam.id);
  return on.ok ? null : `${cam.name}: switched off, but not on with the new engine (${on.error})`;
}

/** Per-camera engine choice (FOLLOW = use the master switch). */
export async function changeCameraEngine(cameraId: string, choice: CameraEngine): Promise<Result> {
  const [cam, master] = await Promise.all([
    prisma.camera.findUniqueOrThrow({ where: { id: cameraId } }),
    getMasterEngine(),
  ]);
  const from = effectiveEngine(cam, master);
  await prisma.camera.update({ where: { id: cam.id }, data: { aiEngine: choice } });
  const to = effectiveEngine({ aiEngine: choice }, master);
  const problem = await handOver(cam, from, to);
  return problem ? { ok: false, error: problem } : { ok: true, message: engineMessage(to) };
}

/** Master switch: every camera set to "Follow" moves to the new engine; switched-on ones are handed over. */
export async function changeMasterEngine(engine: AiEngine): Promise<Result> {
  const before = await getMasterEngine();
  if (before === engine) return { ok: true };
  await setMasterEngine(engine);
  const followers = await prisma.camera.findMany({ where: { aiEngine: "FOLLOW" } });
  const problems = (await Promise.all(followers.map((c) => handOver(c, before, engine)))).filter(
    (p): p is string => p !== null
  );
  if (problems.length) return { ok: false, error: `Engine changed, but: ${problems.join(" · ")}` };
  return { ok: true, message: engineMessage(engine) };
}

function engineMessage(engine: AiEngine) {
  return engine === "WATCHER"
    ? "Now on the new engine. Switched-on cameras continue within about a minute."
    : "Now on the classic engine.";
}
