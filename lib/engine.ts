// Which AI watches each camera. Server-side only.
//   Master switch: Setting row "aiEngine" = VIDEODB (classic, default) | WATCHER (our own watcher on the VM).
//   Per camera:    Camera.aiEngine = FOLLOW (use the master, default) | VIDEODB | WATCHER.
// Both engines stay in the code; switching needs no redeploy.
import { prisma } from "@/lib/prisma";
import type { AiEngine, CameraEngine } from "@/lib/generated/prisma/client";

const MASTER_KEY = "aiEngine";

/** The master switch. Missing or unknown value = VIDEODB. */
export async function getMasterEngine(): Promise<AiEngine> {
  const row = await prisma.setting.findUnique({ where: { key: MASTER_KEY } });
  return row?.value === "WATCHER" ? "WATCHER" : "VIDEODB";
}

/** Sets the master switch (find, then update or create: no upsert in the database's HTTP mode). */
export async function setMasterEngine(engine: AiEngine): Promise<void> {
  const row = await prisma.setting.findUnique({ where: { key: MASTER_KEY } });
  if (row) await prisma.setting.update({ where: { key: MASTER_KEY }, data: { value: engine } });
  else await prisma.setting.create({ data: { key: MASTER_KEY, value: engine } });
}

/** The engine a camera actually uses. */
export function effectiveEngine(camera: { aiEngine: CameraEngine }, master: AiEngine): AiEngine {
  return camera.aiEngine === "FOLLOW" ? master : camera.aiEngine;
}
