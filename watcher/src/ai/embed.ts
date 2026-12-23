// "Meaning numbers" (embeddings) for search (Phase 7): similar meaning → nearby numbers.
// Descriptions and questions use the same model and size, so they can be compared.
import { googleAi } from "./client.ts";
import { settings } from "../settings.ts";

/** The text that represents a description in search: the sentences + objects + colours. */
export function embedText(d: { text: string; objects?: string[]; colours?: string[] }): string {
  const parts = [d.text.trim()];
  if (d.objects?.length) parts.push(`Objects: ${d.objects.join(", ")}.`);
  if (d.colours?.length) parts.push(`Colours: ${d.colours.join(", ")}.`);
  return parts.join(" ");
}

/** Embeddings for up to 100 texts. gemini-embedding-2 combines a list of contents into ONE embedding,
 *  so each text is its own request (8 at a time). */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length > 100) throw new Error("at most 100 texts per call");
  const out: number[][] = new Array(texts.length);
  let next = 0;
  const worker = async () => {
    while (next < texts.length) {
      const i = next++;
      out[i] = await embedOne(texts[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, texts.length) }, worker));
  return out;
}

async function embedOne(text: string): Promise<number[]> {
  const res = await googleAi.models.embedContent({
    model: settings.embedModel,
    contents: text,
    config: { outputDimensionality: settings.embedDims, abortSignal: AbortSignal.timeout(30_000) },
  });
  const v = res.embeddings?.[0]?.values ?? [];
  if (v.length !== settings.embedDims) throw new Error(`unexpected embedding size ${v.length}`);
  return v;
}
