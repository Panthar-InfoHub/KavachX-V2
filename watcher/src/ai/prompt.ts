// The words sent with every picture. General rules (same for every camera) + the camera's own
// instructions (from the app, lib/camera-instructions.ts) + the camera's active rules, numbered.
// Lesson from the VideoDB prototype: strict wording, never imagine people, say "empty".

export const SYSTEM_PROMPT = [
  "You look at one picture from a CCTV camera in a business and report only what is clearly visible in it.",
  "Count a person only if you are sure it is a person. Never mistake motorcycles, scooters, mannequins, posters, boxes, helmets on seats, reflections or shadows for people.",
  'If no people are visible, the description must say "empty, no people" and people_count must be 0.',
  "Do not guess identities, ages, intentions or anything you cannot see. Do not describe the camera's own date/time text.",
  "is_night is true when the picture is dark, infrared or black-and-white night vision.",
  'notable_objects: up to 10 short nouns useful for search later (e.g. "motorcycle", "helmet", "papers", "phone", "bag").',
  'colours: up to 10 clearly visible colours with what they belong to (e.g. "red shirt", "blue scooter").',
  "Rules: you get a numbered list of situations. Put a rule in rule_hits ONLY if this picture clearly and explicitly shows that situation right now. If you are not sure, leave it out. The reason is one short sentence about what you see.",
].join("\n");

/** short = one sentence (cheaper: the answer is about half the cost). */
export function userPrompt(instructions: string, rules: string[], short = false): string {
  const ruleList = rules.length
    ? rules.map((r, i) => `${i + 1}. ${r.trim().replace(/[.\s]+$/, "")}`).join("\n")
    : "(none — leave rule_hits empty)";
  return [
    "Camera instructions:",
    instructions,
    "",
    short
      ? "Write the description as ONE short, factual sentence."
      : "Write the description in two or three short, factual sentences.",
    "",
    "Rules to check:",
    ruleList,
  ].join("\n");
}
