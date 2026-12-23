// Phase 8, step 2: sends every test picture to each setting being compared and saves the answers.
// Run on the VM (watcher folder):
//   set -a; . /etc/kavach/watcher.env; set +a; node scripts/bench-run.ts [config name … | all]
// Answers go to ~/kavach/bench/results/<config>.jsonl. Already-answered pictures are skipped (safe to rerun).
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { GeminiProvider } from "../src/ai/gemini.ts";
import { appApi } from "../src/app-api.ts";
import { BENCH_DIR, CONFIGS, PRICES, TEST_RULES, prefixToPath } from "./bench-config.ts";

const wanted = process.argv.slice(2);
/** Parallel requests. Pay-as-you-go capacity is shared: more than ~2 at once gets "429 resource exhausted". */
const PARALLEL = Number(process.env.BENCH_PARALLEL) || 2;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** On 429 (Google asks us to slow down): wait 5, 10, 20, 40 s and try again. */
async function withBackoff<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const busy = (e as { status?: number }).status === 429 || /RESOURCE_EXHAUSTED|\b429\b/.test((e as Error).message);
      if (!busy || i >= 4) throw e;
      await sleep(5_000 * 2 ** i);
    }
  }
}
const configs = !wanted.length || wanted.includes("all") ? CONFIGS : CONFIGS.filter((c) => wanted.includes(c.name));
const pics = readdirSync(`${BENCH_DIR}/pics`).filter((f) => f.endsWith(".jpg")).sort();
mkdirSync(`${BENCH_DIR}/results`, { recursive: true });

// Each camera's own instructions, exactly as the watcher uses them.
const cams = (await appApi.config()).cameras;
const instructions = new Map(cams.map((c) => [c.mediamtxPath, c.instructions]));

for (const cfg of configs) {
  const file = `${BENCH_DIR}/results/${cfg.name}.jsonl`;
  const done = new Set(
    existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.ok).map((r) => r.pic) : [] // failed ones are tried again
  );
  const [pin, pout] = PRICES[cfg.model] ?? [0, 0];
  const ai = new GeminiProvider({ model: cfg.model, resolution: cfg.resolution, thinking: cfg.thinking, short: cfg.short, priceInPerM: pin, priceOutPerM: pout });
  const todo = pics.filter((p) => !done.has(p));
  console.log(`\n${cfg.name}: ${todo.length} picture(s) to do (${done.size} already done)`);

  let next = 0;
  let cost = 0;
  const worker = async () => {
    while (next < todo.length) {
      const pic = todo[next++];
      const path = prefixToPath(pic.split("__")[0]);
      const rules = TEST_RULES[path] ?? [];
      try {
        const r = await withBackoff(() => ai.describe({ jpeg: readFileSync(`${BENCH_DIR}/pics/${pic}`), instructions: instructions.get(path) ?? "", rules }));
        cost += r.costUsd;
        appendFileSync(file, JSON.stringify({ pic, path, ok: true, scene: r.scene, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd: r.costUsd, ms: r.ms }) + "\n");
      } catch (e) {
        appendFileSync(file, JSON.stringify({ pic, path, ok: false, error: (e as Error).message.slice(0, 300) }) + "\n");
      }
      if (next % 20 === 0) console.log(`  ${next}/${todo.length} · $${cost.toFixed(4)}`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  console.log(`  done · $${cost.toFixed(4)}`);
}
