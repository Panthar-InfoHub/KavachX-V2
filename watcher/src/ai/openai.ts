// GPT-6 Luna for the business chat (ai/write.ts decides when). Plain HTTP, no extra package.
import { settings } from "../settings.ts";
import type { InlineFile } from "./write.ts";

type Body = {
  status?: string;
  error?: { message?: string; code?: string } | null;
  incomplete_details?: { reason?: string } | null;
  output?: { content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number };
};

const filePart = (f: InlineFile) => {
  const url = `data:${f.mime};base64,${f.data}`;
  return f.mime === "application/pdf" ? { type: "input_file", filename: "document.pdf", file_data: url } : { type: "input_image", image_url: url, detail: "high" };
};

/** files: a photo (JPEG, PNG, WebP) or PDF to read along with the prompt; that takes longer and gives longer answers. */
export async function askOpenAi(system: string, prompt: string, schema: unknown, files: InlineFile[] = []) {
  const started = Date.now();
  const timeoutMs = files.length ? settings.openAiFileTimeoutMs : settings.openAiTimeoutMs;
  let res: Response;
  let body: Body;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.openAiKey}` },
      body: JSON.stringify({
        model: settings.openAiModel,
        instructions: system,
        input: files.length ? [{ role: "user", content: [...files.map(filePart), { type: "input_text", text: prompt }] }] : prompt,
        reasoning: { effort: "low" },
        text: { format: { type: "json_schema", name: "answer", strict: true, schema } },
        max_output_tokens: files.length ? 12_000 : 4_000,
        // Not kept as a stored conversation on their side.
        store: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    body = (await res.json()) as Body;
  } catch (e) {
    throw new Error((e as Error).name === "TimeoutError" ? `no answer in ${timeoutMs} ms` : (e as Error).message);
  }
  if (!res.ok) {
    // Their text can repeat a part of the key.
    const why = `HTTP ${res.status} ${body.error?.code ?? ""} ${body.error?.message ?? ""}`.replace(/sk-\S+/g, "[key]").slice(0, 200);
    throw new Error(why);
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
