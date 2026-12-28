// Finds the notes that really say something, by their words. Used by Search and by the business chat.
// Server-side only.
import { prisma } from "@/lib/prisma";
import { bikeInterestIn, says, seenTwice } from "@/lib/report/figures";

export type WordHit = {
  cameraId: string;
  at: number; // unix seconds
  text: string;
  /** Another note within 25 s says it too. A single note is wrong more often. */
  twice: boolean;
};

const FILLER = /^(?:(?:a|an|the|on|in|at|of|to|by|is|are|with|near|and|or|up|down|person|people|someone)\s*)+$/;
const WHO = /^(?:(?:young|old|older|elderly)\s+)?(?:m[ae]n|male|guy|gentlem[ae]n|boy|wom[ae]n|female|lady|ladies|girl|s?he|customer|buyer|visitor|staff(?: member)?|employee|worker|person|people|individual)s?$/;
const BIKE_WORD = /^(?:motor)?(?:cycle|bike)|^scooter/;
const CONTACT_WORD = /^(?:sit|seat|touch|lean|inspect|examin|check|push|hold|crouch)/;

/**
 * Newest first: notes with one thought ("…, while …" starts a new one) that has a word of every group and
 * does not deny it. Someone with a bike must also pass the strict test of the reports, otherwise "sitting
 * near the motorcycles" counts as sitting on one.
 */
export async function notesSaying(
  words: string[][],
  cameraIds: string[],
  range: { from: Date; to: Date },
  take: number,
  /** Someone at a bike: also give notes that say "a person" where a man or woman is wanted (they are judged later). */
  anyone = false
): Promise<WordHit[]> {
  const wanted = words
    .slice(0, 3)
    .map((g) => g.map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z][a-z -]{1,30}$/.test(x) && !FILLER.test(x)).slice(0, 10))
    .filter((g) => g.length);
  const strict = isBikeContact(wanted);
  // One moment is "a man" in one note and "a customer" in the next, so who it is must not decide "seen twice".
  const groups = strict ? wanted.filter((g) => !g.every((x) => WHO.test(x))) : wanted;
  if (!groups.length || !cameraIds.length) return [];
  const rows = await prisma.description.findMany({
    where: {
      cameraId: { in: cameraIds },
      capturedAt: { gte: range.from, lte: range.to },
      AND: groups.map((g) => ({ OR: g.map((x) => ({ text: { contains: x, mode: "insensitive" as const } })) })),
    },
    select: { cameraId: true, capturedAt: true, text: true },
    orderBy: { capturedAt: "desc" },
    take,
  });
  const tests = groups.map((g) => new RegExp(`\\b(?:${g.join("|")})(?:s|es)?\\b`, "i"));
  // "no one at the desk" is searched for as such, so it must not count as a denial.
  const denial = groups.some((g) => g.some((x) => /^(?:no|not|nobody|none|empty|without|un\w+)\b/.test(x)));
  const all = (part: string) => tests.every((t) => t.test(part));
  const hits = rows
    .filter((r) => (denial ? r.text.split(/(?<=[.;])\s+/).some(all) : says(r.text, all)) && (!strict || bikeInterestIn(r.text)))
    .map((r) => ({ cameraId: r.cameraId, at: r.capturedAt.getTime() / 1000, text: r.text }));
  const times = new Map<string, number[]>();
  for (const h of hits) times.set(h.cameraId, [...(times.get(h.cameraId) ?? []), h.at]);
  const who = anyone ? [] : wanted.filter((g) => !groups.includes(g)).map((g) => new RegExp(`\\b(?:${g.join("|")})\\b`, "i"));
  return hits.filter((h) => who.every((w) => w.test(h.text))).map((h) => ({ ...h, twice: seenTwice(h.at, times.get(h.cameraId)!) }));
}

/** Is it about a certain kind of person (man, customer, staff)? Then the words of two notes are not enough. */
export const namesWho = (words: string[][]) => words.some((g) => g.length > 0 && g.every((x) => WHO.test(x.toLowerCase())));

/** Looking for someone touching, sitting on or checking a bike. */
export const isBikeContact = (words: string[][]) =>
  words.some((g) => g.some((x) => BIKE_WORD.test(x.toLowerCase()))) && words.some((g) => g.some((x) => CONTACT_WORD.test(x.toLowerCase())));
