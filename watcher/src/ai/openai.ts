// GPT-6 Luna for the business chat (ai/write.ts decides when). Plain HTTP, no extra package.
import { settings } from "../settings.ts";

/** The service itself does not work now (no credit, limit, down, too slow), so asking again at once is no use. */
export class ServiceDown extends Error {}

type Body = {
  status?: string;
  error?: { message?: string; code?: string } | null;
  incomplete_details?: { reason?: string } | null;
  output?: { content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number };
};

export async function askOpenAi(system: string, prompt: string, schema: unknown) {
  const started = Date.now();
  let res: Response;
  let body: Body;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.openAiKey}` },
      body: JSON.stringify({
        model: settings.openAiModel,
        instructions: system,
        input: prompt,
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "answer", strict: true, schema } },
        max_output_tokens: 4_000,
        // Not kept as a stored conversation on their side.
        store: false,
      }),
      signal: AbortSignal.timeout(settings.openAiTimeoutMs),
    });
    body = (await res.json()) as Body;
  } catch (e) {
    throw new ServiceDown((e as Error).name === "TimeoutError" ? `no answer in ${settings.openAiTimeoutMs} ms` : (e as Error).message);
  }
  if (!res.ok) {
    // Their text can repeat a part of the key.
    const why = `HTTP ${res.status} ${body.error?.code ?? ""} ${body.error?.message ?? ""}`.replace(/sk-\S+/g, "[key]").slice(0, 200);
    // 400 = this one request is not accepted; the next one may be.
    throw res.status === 400 ? new Error(why) : new ServiceDown(why);
  }
  const text = (body.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join("");
  if (body.status !== "completed" || !text) throw new Error(`no full answer (${body.incomplete_details?.reason ?? body.status ?? "unknown"})`);
  return {
    answer: JSON.parse(text) as unknown,
    model: settings.openAiModel,
    inputTokens: body.usage?.input_tokens ?? 0,
    outputTokens: body.usage?.output_tokens ?? 0,
    ms: Date.now() - started,
  };
}
