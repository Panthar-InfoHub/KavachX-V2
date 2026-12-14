"use server";

import { refresh, updateTag } from "next/cache";
import {
  switchOn,
  switchOff,
  checkStarting,
  CREDIT_TAG,
  VIDEO_CHECK_GAP_MS,
  type Result,
} from "@/lib/camera-ai";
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
