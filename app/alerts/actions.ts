"use server";

import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";

export async function reviewAlertAction(alertId: string, review: "correct" | "false_alarm" | "unreviewed") {
  try {
    await prisma.alert.update({ where: { id: alertId }, data: { review } });
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  } finally {
    refresh();
  }
}
