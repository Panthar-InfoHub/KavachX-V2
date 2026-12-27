// Checks that AI errors get the right reason. Run (laptop, watcher folder): node scripts/test-problem.ts
import assert from "node:assert/strict";
import { classify, ProblemTracker } from "../src/problem.ts";

const api = (status: number, message: string) =>
  Object.assign(new Error(JSON.stringify({ error: { code: status, message } })), { status });
const cases: [unknown, string][] = [
  // the real message of 27 Dec 2026
  [api(403, "There are issues with your billing account, please resolve / pay your outstanding balance for project: projects/1"), "billing"],
  [api(402, "Your prepayment credits are depleted"), "billing"],
  [api(429, "Your prepayment credits are depleted"), "billing"],
  [api(403, "Permission 'aiplatform.endpoints.predict' denied"), "access"],
  [api(401, "Request had invalid authentication credentials"), "access"],
  [api(404, "Publisher Model was not found"), "model"],
  [api(429, "Resource exhausted"), "busy"],
  [api(503, "The model is overloaded"), "service"],
  [api(504, "Deadline exceeded"), "no_answer"],
  [new DOMException("The operation was aborted due to timeout", "TimeoutError"), "no_answer"],
  [new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND") }), "no_answer"],
  [new SyntaxError("Unexpected end of JSON input"), "bad_answer"],
  [new Error("empty answer (finish reason MAX_TOKENS)"), "bad_answer"],
];
for (const [e, want] of cases) assert.equal(classify(e), want, String(e));

const t = new ProblemTracker();
t.failed("no_answer"); t.failed("no_answer");
assert.equal(t.current, null, "two slow answers are not a problem yet");
t.failed("no_answer");
assert.equal(t.current, "no_answer");
t.ok();
assert.equal(t.current, null, "a good answer clears it");
t.failed("billing");
assert.equal(t.current, "billing", "billing is reported at once");
console.log(`${cases.length + 5} checks passed`);
