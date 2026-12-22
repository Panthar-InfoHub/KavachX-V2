"use server";

import { refresh, updateTag } from "next/cache";
import {
  checkStarting,
  CREDIT_TAG,
  VIDEO_CHECK_GAP_MS,
  type Result,
} from "@/lib/camera-ai";
import { runHealthCheck } from "@/lib/health";
import { cameraOn, cameraOff, changeCameraEngine } from "@/lib/ai-switch";
import type { CameraEngine } from "@/lib/generated/prisma/client";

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
  return run(() => cameraOn(cameraId));
}

export async function turnOffAction(cameraId: string) {
  return run(() => cameraOff(cameraId));
}

export async function checkStartingAction(cameraId: string) {
  return run(() => checkStarting(cameraId));
}

/** ↻ on the credit box: forget the remembered credit so the page shows the live balance. */
export async function refreshCreditAction() {
  updateTag(CREDIT_TAG);
}

export async function checkHealthAction(cameraId: string) {
  return run(async () => {
    const [r] = await runHealthCheck(cameraId, VIDEO_CHECK_GAP_MS);
    return r ? { ok: true, message: r.note ?? `Health: ${r.status}` } : { ok: false, error: "Camera not found" };
  });
}

export async function changeEngineAction(cameraId: string, choice: CameraEngine) {
  if (!["FOLLOW", "VIDEODB", "WATCHER"].includes(choice)) return { ok: false, error: "Unknown engine" } as Result;
  return run(() => changeCameraEngine(cameraId, choice));
}
