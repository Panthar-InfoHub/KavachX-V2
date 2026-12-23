// Phase 8 benchmark: what is compared, on which cameras, with which test rules.
// Prices are USD per 1M tokens (Vertex list prices, Dec 2026 — check Google's pricing page).

export const BENCH_DIR = process.env.BENCH_DIR ?? `${process.env.HOME}/kavach/bench`;

export const PRICES: Record<string, [inPerM: number, outPerM: number]> = {
  "gemini-3.1-flash-lite": [0.25, 1.5],
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.5-flash": [1.5, 9.0],
};

export type BenchConfig = {
  name: string;
  label: string;
  model: string;
  resolution: "low" | "medium" | "high";
  thinking: "minimal" | "low";
  short: boolean;
  /** The strong model whose answers are the starting truth (people check the disagreements). */
  teacher?: true;
};

export const CONFIGS: BenchConfig[] = [
  { name: "today", label: "Today (3.1 Flash-Lite, medium detail, 2–3 sentences)", model: "gemini-3.1-flash-lite", resolution: "medium", thinking: "minimal", short: false },
  { name: "low-detail", label: "3.1 Flash-Lite, LOW detail", model: "gemini-3.1-flash-lite", resolution: "low", thinking: "minimal", short: false },
  { name: "short", label: "3.1 Flash-Lite, 1 sentence", model: "gemini-3.1-flash-lite", resolution: "medium", thinking: "minimal", short: true },
  { name: "low-short", label: "3.1 Flash-Lite, LOW detail + 1 sentence", model: "gemini-3.1-flash-lite", resolution: "low", thinking: "minimal", short: true },
  { name: "new-model", label: "3.5 Flash-Lite (3.1's replacement), medium detail", model: "gemini-3.5-flash-lite", resolution: "medium", thinking: "minimal", short: false },
  { name: "teacher", label: "Teacher: 3.5 Flash, high detail", model: "gemini-3.5-flash", resolution: "high", thinking: "low", short: false, teacher: true },
];

/** Test rules per camera: real business situations, checked on every picture. */
export const TEST_RULES: Record<string, string[]> = {
  "kavach-site2/ch8": [
    "no one is sitting at the reception desk",
    "a customer is standing at the counter",
    "a person is walking on the stairs or ramp",
  ],
  "kavach-site2/ch3": [
    "a person is touching or sitting on a motorcycle or scooter",
    "a customer is talking with staff at the sales desk",
    "no one is on the showroom floor",
  ],
};

/** "kavach-site2/ch8" ⇄ picture file prefix "kavach-site2_ch8". */
export const pathToPrefix = (p: string) => p.replace("/", "_");
export const prefixToPath = (p: string) => p.replace("_", "/");
