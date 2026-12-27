// Why is the AI not describing this camera? Turns errors into a short code that goes to the app with the
// heartbeat. The app has the words for each code (lib/problems.ts in the app, keep in step).
export type ProblemCode =
  | "billing" | "access" | "model" | "busy" | "service" | "no_answer" | "bad_answer" | "daily_limit" | "no_pictures";

/** These don't pass by themselves, so they are reported at once; the others only after a few in a row. */
const AT_ONCE = new Set<ProblemCode>(["billing", "access", "model", "daily_limit"]);
const IN_A_ROW = 3;

export function classify(e: unknown): ProblemCode {
  const err = e as { status?: number; name?: string; message?: string; cause?: unknown };
  const text = `${err?.message ?? e} ${(err?.cause as Error)?.message ?? ""}`;
  const status = err?.status ?? Number(/"code":\s*(\d{3})/.exec(text)?.[1] ?? 0);
  if (status === 402 || (status >= 400 && status < 500 && /billing|outstanding balance|prepa(y|id)/i.test(text))) return "billing";
  if (status === 401 || status === 403) return "access";
  if (status === 404) return "model";
  if (status === 429) return "busy";
  if (status === 408 || status === 504) return "no_answer";
  if (status >= 500) return "service";
  if (/timeout|abort|fetch failed|ENOTFOUND|ECONN|EAI_AGAIN|socket|network/i.test(`${err?.name} ${text}`)) return "no_answer";
  if (/default credentials|refresh.*access token|metadata/i.test(text)) return "access";
  return "bad_answer";
}

/** Per camera: remembers the current problem until a good answer clears it. */
export class ProblemTracker {
  private code: ProblemCode | null = null;
  private fails = 0;

  ok() {
    this.code = null;
    this.fails = 0;
  }

  failed(code: ProblemCode) {
    this.fails++;
    if (AT_ONCE.has(code) || this.fails >= IN_A_ROW) this.code = code;
  }

  get current() {
    return this.code;
  }
}
