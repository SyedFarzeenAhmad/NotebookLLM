import { QdrantClient } from "@qdrant/js-client-rest";

export const COLLECTION_NAME = "notebooklm";

let cachedClient: QdrantClient | null = null;
let bootstrapped = false;

export function getQdrantClient(): QdrantClient {
  if (cachedClient) return cachedClient;
  const url = process.env.QDRANT_URL;
  const apiKey = process.env.QDRANT_API_KEY;
  if (!url) throw new Error("QDRANT_URL is not configured");
  cachedClient = new QdrantClient({ url, apiKey });
  return cachedClient;
}

async function createCollection(client: QdrantClient, dim: number): Promise<void> {
  await client.createCollection(COLLECTION_NAME, {
    vectors: { size: dim, distance: "Cosine" },
  });
  await client.createPayloadIndex(COLLECTION_NAME, {
    field_name: "metadata.notebookId",
    field_schema: "keyword",
  });
}

/**
 * Creates the Qdrant collection if it doesn't exist, or recreates it if the
 * stored vector dimension doesn't match the current embedding model's output.
 * dim is detected at runtime from a live embedding call (see lib/rag.ts).
 */
export async function ensureCollection(dim: number): Promise<void> {
  if (bootstrapped) return;
  const client = getQdrantClient();
  const { collections } = await client.getCollections();
  const exists = collections.some((c) => c.name === COLLECTION_NAME);

  if (exists) {
    const info = await client.getCollection(COLLECTION_NAME);
    const vectors = info.config?.params?.vectors as { size?: number } | undefined;
    const existingDim = vectors?.size;
    if (existingDim !== undefined && existingDim !== dim) {
      console.log(
        `[qdrant] Dimension mismatch (existing: ${existingDim}, model: ${dim}). Recreating collection…`,
      );
      await client.deleteCollection(COLLECTION_NAME);
      await createCollection(client, dim);
    }
  } else {
    await createCollection(client, dim);
  }

  bootstrapped = true;
}
