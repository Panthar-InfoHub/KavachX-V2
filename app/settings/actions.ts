"use server";

import { refresh } from "next/cache";
import { changeMasterEngine } from "@/lib/ai-switch";
import type { Result } from "@/lib/camera-ai";
import { isSmartWatching, type SmartWatching } from "@/lib/smart-options";
import { saveSmartWatching } from "@/lib/smart-watching";

export async function setMasterEngineAction(engine: "VIDEODB" | "WATCHER"): Promise<Result> {
  if (engine !== "VIDEODB" && engine !== "WATCHER") return { ok: false, error: "Unknown engine" };
  try {
    return await changeMasterEngine(engine);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  } finally {
    refresh();
  }
}

export async function setSmartWatchingAction(next: SmartWatching): Promise<Result> {
  if (!isSmartWatching(next)) return { ok: false, error: "This choice is not possible." };
  try {
    await saveSmartWatching(next);
    return { ok: true };
  } catch (e) {
    console.error(`smart watching not saved: ${(e as Error).message}`);
    return { ok: false, error: "Not saved. Please try again." };
  } finally {
    refresh();
  }
}
