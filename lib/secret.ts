// Compares a token from a request with a secret env var, in constant time.
import { timingSafeEqual } from "node:crypto";

export function secretMatches(
  provided: string | null | undefined,
  envName: "WEBHOOK_TOKEN" | "CRON_SECRET" | "WORKER_TOKEN"
): boolean {
  const expected = process.env[envName];
  if (!expected || !provided) return false; // missing secret = always deny
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
