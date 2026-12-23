// Google Gemini (through Vertex AI by default, see settings.aiBackend) as the vision provider. One picture → JSON (sceneSchema). Timeout + 1 retry.
import { MediaResolution, ThinkingLevel } from "@google/genai";
import { googleAi } from "./client.ts";
import { settings } from "../settings.ts";
import { SYSTEM_PROMPT, userPrompt } from "./prompt.ts";
import { sceneJsonSchema, sceneSchema, type DescribeInput, type DescribeResult, type VisionProvider } from "./types.ts";

const RESOLUTION: Record<string, MediaResolution> = {
  low: MediaResolution.MEDIA_RESOLUTION_LOW,
  medium: MediaResolution.MEDIA_RESOLUTION_MEDIUM,
  high: MediaResolution.MEDIA_RESOLUTION_HIGH,
};
const THINKING: Record<string, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

/** Per-run overrides (the benchmark tries several); the watcher uses the settings defaults. */
export type GeminiOptions = {
  model?: string;
  resolution?: string; // low | medium | high
  thinking?: string; // minimal | low | medium | high
  short?: boolean; // one-sentence description
  priceInPerM?: number;
  priceOutPerM?: number;
};

export class GeminiProvider implements VisionProvider {
  readonly model: string;
  private readonly ai = googleAi;
  private readonly o: Required<GeminiOptions>;

  constructor(options: GeminiOptions = {}) {
    this.o = {
      model: options.model ?? settings.aiModel,
      resolution: options.resolution ?? settings.aiMediaResolution,
      thinking: options.thinking ?? settings.aiThinking,
      short: options.short ?? settings.aiShortAnswer,
      priceInPerM: options.priceInPerM ?? settings.aiPriceInputPerM,
      priceOutPerM: options.priceOutPerM ?? settings.aiPriceOutputPerM,
    };
    this.model = this.o.model;
  }

  async describe(input: DescribeInput): Promise<DescribeResult> {
    try {
      return await this.once(input);
    } catch (e) {
      // Retry only timeouts, rate limits and server errors; a bad request or billing problem
      // (400, 402, 403, 404) won't get better by repeating it.
      const status = (e as { status?: number }).status;
      if (status && status < 500 && status !== 408 && status !== 429) throw e;
      return await this.once(input);
    }
  }

  private async once(input: DescribeInput): Promise<DescribeResult> {
    const started = Date.now();
    const res = await this.ai.models.generateContent({
      model: this.model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: input.jpeg.toString("base64") } },
            { text: userPrompt(input.instructions, input.rules, this.o.short) },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: sceneJsonSchema,
        mediaResolution: RESOLUTION[this.o.resolution] ?? MediaResolution.MEDIA_RESOLUTION_MEDIUM,
        thinkingConfig: { thinkingLevel: THINKING[this.o.thinking] ?? ThinkingLevel.MINIMAL },
        maxOutputTokens: 1000,
        abortSignal: AbortSignal.timeout(settings.aiTimeoutMs),
      },
    });

    const text = res.text;
    if (!text) throw new Error(`empty answer (finish reason ${res.candidates?.[0]?.finishReason ?? "unknown"})`);
    const scene = sceneSchema.parse(JSON.parse(text));

    const u = res.usageMetadata;
    const inputTokens = u?.promptTokenCount ?? 0;
    // Thinking tokens are billed as output.
    const outputTokens = (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0);
    const costUsd =
      (inputTokens * this.o.priceInPerM + outputTokens * this.o.priceOutPerM) / 1_000_000;

    return { scene, model: this.model, inputTokens, outputTokens, costUsd, ms: Date.now() - started };
  }
}
