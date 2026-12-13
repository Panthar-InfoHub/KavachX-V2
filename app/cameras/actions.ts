"use server";

import { refresh } from "next/cache";
import { switchOn, switchOff, checkStarting, type Result } from "@/lib/camera-ai";
import { runHealthCheck } from "@/lib/health";

async function run(fn: () => Promise<Result>): Promise<Result> {
  try {
    return await fn();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  } finally {
    refresh();
  }
}

export async function turnOnAction(cameraId: string) {
  return run(() => switchOn(cameraId));
}

export async function turnOffAction(cameraId: string) {
  return run(() => switchOff(cameraId));
}

export async function checkStartingAction(cameraId: string) {
  return run(() => checkStarting(cameraId));
}

export async function checkHealthAction(cameraId: string) {
  return run(async () => {
    const [r] = await runHealthCheck(cameraId);
    return r ? { ok: true, message: r.note ?? `Health: ${r.status}` } : { ok: false, error: "Camera not found" };
  });
}
