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

/** Embeddings for up to 100 texts in one call. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (!texts.length) return [];
  if (texts.length > 100) throw new Error("at most 100 texts per call");
  const res = await googleAi.models.embedContent({
    model: settings.embedModel,
    contents: texts,
    config: { outputDimensionality: settings.embedDims, abortSignal: AbortSignal.timeout(30_000) },
  });
  const out = (res.embeddings ?? []).map((e) => e.values ?? []);
  if (out.length !== texts.length || out.some((v) => v.length !== settings.embedDims)) {
    throw new Error(`unexpected embedding answer (${out.length} for ${texts.length} texts)`);
  }
  return out;
}
