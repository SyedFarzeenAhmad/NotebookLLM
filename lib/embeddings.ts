import { Embeddings, type EmbeddingsParams } from "@langchain/core/embeddings";
import { GoogleGenAI } from "@google/genai";

const EMBED_MODEL = "gemini-embedding-2";
const BATCH_SIZE = 15;   // concurrent calls per batch
const BATCH_GAP_MS = 10_000; // 15 calls × 6 batches/min = 90 RPM — under the 100 RPM free limit

export class GeminiEmbeddings extends Embeddings {
  private ai: GoogleGenAI;

  constructor(apiKey: string, params?: EmbeddingsParams) {
    super(params ?? {});
    this.ai = new GoogleGenAI({ apiKey });
  }

  private sleep(ms: number) {
    return new Promise<void>((r) => setTimeout(r, ms));
  }

  async embedQuery(text: string): Promise<number[]> {
    for (let attempt = 0; attempt <= 3; attempt++) {
      try {
        const response = await this.ai.models.embedContent({
          model: EMBED_MODEL,
          contents: text,
        });
        const values = response.embeddings?.[0]?.values;
        if (!values?.length) {
          throw new Error(
            "Gemini returned an empty embedding — check your API key and model access",
          );
        }
        return values;
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status;
        if (status === 429 && attempt < 3) {
          // Parse "Please retry in Xs" from the error message
          const msg = String((err as { message?: string })?.message ?? "");
          const match = msg.match(/retry in (\d+(?:\.\d+)?)s/i);
          const waitMs = match
            ? Math.ceil(parseFloat(match[1])) * 1000 + 1_500
            : 62_000;
          console.log(
            `[embed] Rate limit (429). Retrying in ${Math.ceil(waitMs / 1000)}s…`,
          );
          await this.sleep(waitMs);
        } else {
          throw err;
        }
      }
    }
    throw new Error("[embed] Max retries exceeded");
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    const results: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      if (i > 0) {
        // Pace between batches to stay under the 100 RPM free-tier quota
        await this.sleep(BATCH_GAP_MS);
      }
      const batch = texts.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(batch.map((t) => this.embedQuery(t)));
      results.push(...batchResults);
    }
    return results;
  }
}
