// Smart watching (New engine): the choices on the Control Room page and what each costs. No database here,
// so the page's client code can use it. The watcher applies it in watcher/src/smart.ts.

export const BIG_CHOICES = [10, 20, 30, 60] as const;
export const SMALL_CHOICES = [30, 60, 120] as const;

/** Seconds between two looks when a lot (big) or a little (small) is moving. */
export type SmartWatching = { on: boolean; big: number; small: number };

export const SMART_DEFAULT: SmartWatching = { on: true, big: 20, small: 60 };

/** Only the listed choices, and never slower for big changes than for small ones. */
export function isSmartWatching(x: unknown): x is SmartWatching {
  const s = x as SmartWatching | null;
  return (
    typeof s === "object" && s !== null && typeof s.on === "boolean" &&
    (BIG_CHOICES as readonly number[]).includes(s.big) && (SMALL_CHOICES as readonly number[]).includes(s.small) && s.big <= s.small
  );
}

/**
 * Rupees per camera for 30 days, "big/small". Worked out from the 9,855 pictures of the showroom on
 * 27 to 29 Dec 2026 and set to a normal full day (₹200 without smart watching), at ₹92.4 per dollar.
 */
const RUPEES: Record<string, number> = {
  "10/30": 2900, "10/60": 2100, "10/120": 1700,
  "20/30": 2400, "20/60": 1600, "20/120": 1200,
  "30/30": 2200, "30/60": 1400, "30/120": 1100,
  "60/60": 1200, "60/120": 800,
};
const RUPEES_OFF = 6000;

export const monthlyRupees = (s: SmartWatching) => (s.on ? RUPEES[`${s.big}/${s.small}`] : RUPEES_OFF);
