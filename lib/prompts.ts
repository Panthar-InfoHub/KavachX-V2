// Wording helpers. No secrets, no server calls: safe to use in the browser (rule preview).

/** The instruction VideoDB uses to describe each 10-second window. */
export function describePrompt(cameraInstructions: string): string {
  return [
    cameraInstructions,
    "Write two or three short, factual sentences.",
    "Count the people you can clearly see.",
    "Never describe something you are not sure about.",
  ].join(" ");
}

/** Turns a rule as typed into strict wording that avoids false alarms. */
export function strictRule(textAsTyped: string): string {
  const t = textAsTyped.trim().replace(/[.\s]+$/, "");
  return (
    `Trigger only if the description explicitly says: ${t}. ` +
    `Do not trigger if the description says "empty", "no people", or does not clearly mention this. ` +
    `Do not guess.`
  );
}

