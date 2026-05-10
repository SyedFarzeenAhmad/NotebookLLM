import { QdrantVectorStore } from "@langchain/qdrant";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { COLLECTION_NAME, ensureCollection, getQdrantClient } from "./qdrant";
import { GeminiEmbeddings } from "./embeddings";

// Cached after the first live embed call so we don't repeat it every request.
let detectedDim: number | null = null;

export function getEmbeddings(): GeminiEmbeddings {
  const apiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? "";
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");
  return new GeminiEmbeddings(apiKey);
}

async function getEmbeddingDim(embeddings: GeminiEmbeddings): Promise<number> {
  if (detectedDim !== null) return detectedDim;
  const vec = await embeddings.embedQuery("ping");
  detectedDim = vec.length;
  return detectedDim;
}

/**
 * Chunking strategy: RecursiveCharacterTextSplitter.
 * Splits on paragraph → line → sentence → word boundaries, preserving semantic
 * units when possible. Each chunk is ~1000 chars with a 200-char overlap so
 * context that spans a chunk boundary is still recoverable.
 */
export async function chunkText(
  text: string,
  metadata: Record<string, unknown>,
): Promise<Document[]> {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 200,
    separators: ["\n\n", "\n", ". ", " ", ""],
  });
  const docs = await splitter.createDocuments([text], [metadata]);
  return docs.map(
    (d, i) =>
      new Document({
        pageContent: d.pageContent,
        metadata: { ...d.metadata, chunkIndex: i },
      }),
  );
}

export async function indexDocuments(docs: Document[]): Promise<void> {
  const embeddings = getEmbeddings();
  const dim = await getEmbeddingDim(embeddings);
  await ensureCollection(dim);
  const store = await QdrantVectorStore.fromExistingCollection(embeddings, {
    client: getQdrantClient(),
    collectionName: COLLECTION_NAME,
  });
  await store.addDocuments(docs);
}

export async function retrieveChunks(
  question: string,
  notebookId: string,
  k = 5,
): Promise<Document[]> {
  const embeddings = getEmbeddings();
  const dim = await getEmbeddingDim(embeddings);
  await ensureCollection(dim);
  const store = await QdrantVectorStore.fromExistingCollection(embeddings, {
    client: getQdrantClient(),
    collectionName: COLLECTION_NAME,
  });
  const filter = {
    must: [{ key: "metadata.notebookId", match: { value: notebookId } }],
  };
  return store.similaritySearch(question, k, filter);
}
