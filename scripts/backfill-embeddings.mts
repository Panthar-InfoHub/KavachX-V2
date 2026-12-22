// Phase 7: adds meaning numbers (embeddings) to descriptions saved without them (before Phase 7, or when
// embedding failed). Uses the watcher's endpoint on the VM, 100 descriptions per call.
// Run (terminal, app folder):  node --env-file=.env.local --import tsx scripts/backfill-embeddings.mts
// Needs VM_WORKER_URL, CF_ACCESS_CLIENT_ID/SECRET, WORKER_TOKEN in .env.local.
import { prisma } from "../lib/prisma";
import { Prisma } from "../lib/generated/prisma/client";
import { embedOnVm } from "../lib/vm-worker";
import { vectorLiteral } from "../lib/worker";

/** Same text as the watcher embeds (watcher/src/ai/embed.ts → embedText): keep the two in step. */
function embedText(d: { text: string; objects: string[]; colours: string[] }): string {
  const parts = [d.text.trim()];
  if (d.objects.length) parts.push(`Objects: ${d.objects.join(", ")}.`);
  if (d.colours.length) parts.push(`Colours: ${d.colours.join(", ")}.`);
  return parts.join(" ");
}

let done = 0;
for (;;) {
  const rows = await prisma.$queryRaw<{ id: string; text: string; objects: string[]; colours: string[] }[]>`
    SELECT "id", "text", "objects", "colours" FROM "Description"
    WHERE "embedding" IS NULL ORDER BY "capturedAt" LIMIT 100`;
  if (!rows.length) break;
  const vectors = await embedOnVm(rows.map(embedText));
  const values = Prisma.join(rows.map((r, i) => Prisma.sql`(${r.id}, ${vectorLiteral(vectors[i])})`));
  await prisma.$executeRaw`UPDATE "Description" AS t SET "embedding" = v.e::halfvec FROM (VALUES ${values}) AS v(id, e) WHERE t."id" = v.id`;
  done += rows.length;
  console.log(`${done} done`);
}
console.log(`Finished: ${done} description(s) now have meaning numbers.`);
