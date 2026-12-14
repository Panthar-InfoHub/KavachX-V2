// Small alert helpers (server-side only).
import { prisma } from "@/lib/prisma";

/** Id of the newest alert (any camera/type), or null. The Alerts page polls this to spot new alerts. */
export async function latestAlertId(): Promise<string | null> {
  const a = await prisma.alert.findFirst({ orderBy: { receivedAt: "desc" }, select: { id: true } });
  return a?.id ?? null;
}
