"use server";

import { refresh } from "next/cache";
import { createRule, pauseRule, resumeRule, deleteRule, type Result } from "@/lib/rules";

async function run(fn: () => Promise<Result>): Promise<Result> {
  try {
    return await fn();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  } finally {
    refresh();
  }
}

export async function createRuleAction(input: { cameraId: string; text: string; cooldownMinutes: number }) {
  return run(() => createRule(input));
}

export async function pauseRuleAction(ruleId: string) {
  return run(() => pauseRule(ruleId));
}

export async function resumeRuleAction(ruleId: string) {
  return run(() => resumeRule(ruleId));
}

export async function deleteRuleAction(ruleId: string) {
  return run(() => deleteRule(ruleId));
}
