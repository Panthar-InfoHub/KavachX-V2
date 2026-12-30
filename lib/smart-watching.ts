// Smart watching as saved: Setting row "smartWatching" = JSON of SmartWatching. Missing or broken = the default.
// The watcher gets it with its config every 60 s, so a change needs no restart. Server-side only.
import { prisma } from "@/lib/prisma";
import { isSmartWatching, SMART_DEFAULT, type SmartWatching } from "@/lib/smart-options";

const KEY = "smartWatching";

export async function getSmartWatching(): Promise<SmartWatching> {
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  if (!row) return SMART_DEFAULT;
  try {
    const saved: unknown = JSON.parse(row.value);
    return isSmartWatching(saved) ? saved : SMART_DEFAULT;
  } catch {
    return SMART_DEFAULT;
  }
}

/** Find, then update or create: no upsert in the database's HTTP mode. */
export async function saveSmartWatching({ on, big, small }: SmartWatching): Promise<void> {
  const value = JSON.stringify({ on, big, small });
  const row = await prisma.setting.findUnique({ where: { key: KEY } });
  if (row) await prisma.setting.update({ where: { key: KEY }, data: { value } });
  else await prisma.setting.create({ data: { key: KEY, value } });
}
