// GPT-6 Luna for single cameras, for a set time (trial of 2 Jan 2027). Same words and answer shape as Gemini.
// Gemini reads the picture when Luna fails, so the camera never has a gap.
import { settings } from "../settings.ts";
import { log } from "../log.ts";
import { SYSTEM_PROMPT, userPrompt } from "./prompt.ts";
import { sceneJsonSchema, sceneSchema, type DescribeInput, type DescribeResult, type VisionProvider } from "./types.ts";

/** USD per 1 million tokens (1 Jan 2027). Text seen for the first time is charged a little more, repeated text much less. */
const PRICE = { in: 0.1, cached: 0.01, cacheWrite: 0.125, out: 0.5 };
/** No credit, limit reached or a wrong key: asking again at once does not help. */
const REST_MS = 5 * 60_000;

type Body = {
  status?: string;
  error?: { code?: string; message?: string } | null;
  output?: { content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens: number; output_tokens: number; input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } };
};
type JsonSchema = { type?: string; properties?: Record<string, unknown>; items?: unknown };

/** OpenAI wants "nothing else allowed" on every object. */
function strict(x: unknown): unknown {
  const s = x as JsonSchema;
  if (s.type === "object") return { ...s, additionalProperties: false, properties: Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, v]) => [k, strict(v)])) };
  return s.type === "array" ? { ...s, items: strict(s.items) } : s;
}
const SCHEMA = strict(sceneJsonSchema);

/** A failed try; costUsd = what it cost all the same. */
class LunaError extends Error {
  status: number;
  costUsd: number;
  constructor(message: string, status = 0, costUsd = 0) {
    super(message.replace(/sk-\S+/g, "[key]").slice(0, 200)); // their text can repeat a part of the key
    this.status = status;
    this.costUsd = costUsd;
  }
}

async function askLuna(input: DescribeInput): Promise<DescribeResult> {
  const started = Date.now();
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.openAiCameraKey}` },
    body: JSON.stringify({
      model: settings.openAiModel,
      instructions: SYSTEM_PROMPT,
      input: [
        {
          role: "user",
          content: [
            { type: "input_image", image_url: `data:image/jpeg;base64,${input.jpeg.toString("base64")}`, detail: "high" },
            { type: "input_text", text: userPrompt(input.instructions, input.rules) },
          ],
        },
      ],
      reasoning: { effort: "low" },
      text: { format: { type: "json_schema", name: "scene", strict: true, schema: SCHEMA } },
      max_output_tokens: 2_000,
      store: false,
    }),
    signal: AbortSignal.timeout(settings.openAiCameraTimeoutMs),
  });
  const body = (await res.json().catch(() => ({}))) as Body;
  if (!res.ok) throw new LunaError(`HTTP ${res.status} ${body.error?.code ?? ""} ${body.error?.message ?? ""}`, res.status);

  const inputTokens = body.usage?.input_tokens ?? 0;
  const outputTokens = body.usage?.output_tokens ?? 0; // thinking included
  const cached = body.usage?.input_tokens_details?.cached_tokens ?? 0;
  const written = body.usage?.input_tokens_details?.cache_write_tokens ?? 0;
  const costUsd = ((inputTokens - cached - written) * PRICE.in + cached * PRICE.cached + written * PRICE.cacheWrite + outputTokens * PRICE.out) / 1_000_000;
  try {
    const text = (body.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join("");
    return { scene: sceneSchema.parse(JSON.parse(text)), model: settings.openAiModel, inputTokens, outputTokens, costUsd, ms: Date.now() - started };
  } catch {
    throw new LunaError(`no usable answer (${body.status ?? "unknown"})`, 0, costUsd);
  }
}

/** Is it this camera's time on Luna? */
export const onLuna = (path: string, now: number) =>
  !!settings.openAiCameraKey && settings.openAiCameras.includes(path) && now >= settings.openAiCamerasFrom && now < settings.openAiCamerasUntil;

/** The AI for one camera: Luna in its time, otherwise (or when Luna fails) the normal one. */
export function aiFor(path: string, normal: VisionProvider): VisionProvider {
  let restUntil = 0;
  return {
    model: normal.model,
    async describe(input) {
      const now = Date.now();
      if (!onLuna(path, now) || now < restUntil) return normal.describe(input);
      try {
        return await askLuna(input);
      } catch (e) {
        const err = e as Partial<LunaError> & Error;
        if (err.status && [401, 403, 429].includes(err.status)) restUntil = now + REST_MS;
        log.warn(path, `${settings.openAiModel} failed, ${normal.model} reads this picture: ${err.message}`);
        const r = await normal.describe(input);
        return { ...r, costUsd: r.costUsd + (err.costUsd ?? 0) };
      }
    },
  };
}
