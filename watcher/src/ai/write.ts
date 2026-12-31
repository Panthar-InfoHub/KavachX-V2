// Writes the words of a business report, or a chat answer (quick = a faster,
// cheaper model). The app sends the instructions, the facts and the shape of the answer; it also checks the result.
// files: a photo or PDF the owner attached in the chat, read along with the prompt.
import { ThinkingLevel } from "@google/genai";
import { googleAi } from "./client.ts";
import { settings } from "../settings.ts";
import { log } from "../log.ts";
import { askOpenAi, ServiceDown } from "./openai.ts";

/** data = base64 */
export type InlineFile = { mime: string; data: string };

/** A chat answer normally takes 1 to 3 seconds: when one hangs, asking again is faster than waiting for it. */
export async function writeJson(system: string, prompt: string, schema: unknown, quick = false, files: InlineFile[] = []) {
  if (!quick) return once(system, prompt, schema, false, settings.writeTimeoutMs, files);
  const half = settings.chatTimeoutMs / 2;
  try {
    return await once(system, prompt, schema, true, half, files);
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status && status < 500 && status !== 408 && status !== 429) throw e;
    return once(system, prompt, schema, true, half, files);
  }
}

/** After a failure the chat goes straight to Gemini for a minute, so nobody waits for a service that is down. */
const REST_MS = 60_000;
let restUntil = 0;

/** The chat's two main steps (understand, answer): GPT-6 Luna, with Gemini as the backup. */
export async function writeChat(system: string, prompt: string, schema: unknown) {
  if (settings.chatProvider === "openai" && settings.openAiKey && Date.now() >= restUntil) {
    try {
      return await askOpenAi(system, prompt, schema);
    } catch (e) {
      if (e instanceof ServiceDown) restUntil = Date.now() + REST_MS;
      log.warn("chat", `${settings.openAiModel} failed, ${settings.writeModel} answers instead: ${(e as Error).message}`);
    }
  }
  return once(system, prompt, schema, false, 20_000, []);
}

async function once(system: string, prompt: string, schema: unknown, quick: boolean, timeoutMs: number, files: InlineFile[]) {
  const started = Date.now();
  const model = quick ? settings.chatModel : settings.writeModel;
  const res = await googleAi.models.generateContent({
    model,
    contents: [{ role: "user", parts: [...files.map((f) => ({ inlineData: { mimeType: f.mime, data: f.data } })), { text: prompt }] }],
    config: {
      systemInstruction: system,
      responseMimeType: "application/json",
      responseJsonSchema: schema,
      thinkingConfig: { thinkingLevel: quick ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW },
      maxOutputTokens: quick ? 2_000 : 12_000,
      abortSignal: AbortSignal.timeout(timeoutMs),
    },
  });
  if (!res.text) throw new Error(`empty answer (finish reason ${res.candidates?.[0]?.finishReason ?? "unknown"})`);
  const u = res.usageMetadata;
  return {
    answer: JSON.parse(res.text) as unknown,
    model,
    inputTokens: u?.promptTokenCount ?? 0,
    outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
    ms: Date.now() - started,
  };
}
