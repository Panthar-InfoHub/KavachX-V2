// What every AI provider must do (Phase 8 adds more providers behind this same shape).
import { z } from "zod";

/** The AI's answer for one picture. rule_hits use the rule NUMBERS from the prompt (1, 2, …). */
export const sceneSchema = z.object({
  description: z.string().min(1),
  people_count: z.number().int().min(0),
  notable_objects: z.array(z.string()).default([]),
  colours: z.array(z.string()).default([]),
  is_night: z.boolean().default(false),
  rule_hits: z.array(z.object({ rule: z.number().int(), reason: z.string() })).default([]),
});
export type Scene = z.infer<typeof sceneSchema>;

/** The same shape as a JSON Schema, for providers that support structured output. */
export const sceneJsonSchema = {
  type: "object",
  properties: {
    description: { type: "string", description: "Two or three short, factual sentences." },
    people_count: { type: "integer", description: "People clearly visible; 0 if none." },
    notable_objects: { type: "array", items: { type: "string" }, description: "Up to 10 short nouns." },
    colours: { type: "array", items: { type: "string" }, description: 'Up to 10, e.g. "red shirt".' },
    is_night: { type: "boolean" },
    rule_hits: {
      type: "array",
      items: {
        type: "object",
        properties: { rule: { type: "integer" }, reason: { type: "string" } },
        required: ["rule", "reason"],
      },
    },
  },
  required: ["description", "people_count", "notable_objects", "colours", "is_night", "rule_hits"],
} as const;

export type DescribeInput = { jpeg: Buffer; instructions: string; rules: string[] };

export type DescribeResult = {
  scene: Scene;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  ms: number;
};

export interface VisionProvider {
  readonly model: string;
  describe(input: DescribeInput): Promise<DescribeResult>;
}
