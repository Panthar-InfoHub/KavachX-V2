"use server";

import { refresh } from "next/cache";
import { changeMasterEngine } from "@/lib/ai-switch";
import type { Result } from "@/lib/camera-ai";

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
