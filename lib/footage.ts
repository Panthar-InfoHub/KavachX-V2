// Pictures for the screens come from alert clips we already saved: a still is a clip paused at the right second.
import { publicUrl } from "@/lib/r2";

export type FootageSource = {
  src: string;
  /** Second of the clip that shows what raised the alert. */
  seek: number;
  /** Classic-engine clips carry the provider's watermark, which must stay covered. */
  cover: boolean;
};

/** Watcher clips start 15 s before the first sighting (see watcher/src/alerts.ts). */
const LEAD_IN_S = 15;

type SavedClip = { key: string; source: string; expiresAt: Date | null };

export function footageOf(clip: SavedClip | null | undefined, now = new Date()): FootageSource | null {
  if (!clip || (clip.expiresAt && clip.expiresAt < now)) return null;
  const ours = clip.source === "watcher";
  return { src: publicUrl(clip.key), seek: ours ? LEAD_IN_S : 1, cover: !ours };
}

/** Fields footageOf needs, for Prisma selects. */
export const footageSelect = { key: true, source: true, expiresAt: true } as const;
