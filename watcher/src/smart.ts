// The smart guard: decides whether a picture is worth an AI call. The more moves, the more often.
//   almost nothing changed → only the regular check (every forceSendMinutes)
//   a little changed       → at most one picture every smallGapS
//   a lot changed          → at most one picture every bigGapS
//   second look            → the very next picture: a rule was hit once, or someone is at a bike. Alerts and
//                            reports count only what two pictures in a row say.
// Pure (no clock, no settings), so it can be replayed on old recordings.

export type SmartTimings = {
  /** false = every changed picture goes to the AI (how it worked before 30 Dec 2026). */
  on: boolean;
  bigGapS: number;
  smallGapS: number;
  /** This share of the picture (0–1) or more is a big change. */
  bigShare: number;
};

export type Look = {
  /** Share of the picture that changed since the last one sent to the AI (0–1). */
  share: number;
  /** Seconds since that picture was taken. */
  sinceS: number;
  /** The last picture showed something that needs a second one to be sure. */
  secondLook: boolean;
};

export type Limits = { minShare: number; forceS: number; frameS: number };

/** Why this picture goes to the AI, or null = skip it. */
export function whySend(look: Look, t: SmartTimings, limits: Limits): string | null {
  const changed = `${(look.share * 100).toFixed(1)}% changed`;
  if (t.on && look.secondLook) return `second look, ${changed}`;
  if (look.share < limits.minShare) return look.sinceS >= limits.forceS ? "regular check" : null;
  if (!t.on) return changed;
  const gap = look.share >= t.bigShare ? t.bigGapS : t.smallGapS;
  // Pictures do not arrive to the second: half a picture early is on time.
  return look.sinceS >= gap - limits.frameS / 2 ? changed : null;
}
