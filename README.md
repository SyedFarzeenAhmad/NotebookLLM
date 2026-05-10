# NotebookLM RAG

A NotebookLM-style RAG app: upload a PDF or text file, then chat with it. Answers are generated only from the document's content — never from the LLM's general knowledge.

Built with Next.js (App Router), Qdrant Cloud, Google Gemini, and LangChain.

## How it works

```
┌─────────┐   upload    ┌─────────────┐   chunk    ┌───────────┐   embed    ┌──────────┐
│ Browser │ ──────────▶ │ /api/upload │ ─────────▶ │ Splitter  │ ─────────▶ │ Qdrant   │
└─────────┘             └─────────────┘            └───────────┘            └──────────┘
     │                                                                            │
     │                                                                            │
     │  question                ┌────────────┐    retrieve top-k filtered         │
     └─────────────────────────▶│ /api/chat  │ ◀──────────────────────────────────┘
                                └────────────┘
                                       │ context + question
                                       ▼
                                  ┌─────────┐
                                  │ Gemini  │ ── grounded answer ─▶ Browser
                                  └─────────┘
```

### RAG pipeline

1. **Ingestion** — `/api/upload` accepts a `multipart/form-data` POST. PDFs are parsed with `pdf-parse`; `.txt` files are decoded as UTF-8.
2. **Chunking** — `RecursiveCharacterTextSplitter` from `@langchain/textsplitters`, configured at **1000-char chunks with 200-char overlap**, splitting on `\n\n` → `\n` → `. ` → ` ` boundaries (paragraph → line → sentence → word). The overlap preserves context that crosses a chunk boundary so retrieval doesn't lose semantic continuity.
3. **Embedding** — Google's `text-embedding-004` (768-dim). Free on the Gemini API and strong on short-doc semantic retrieval.
4. **Storage** — Qdrant Cloud, single collection `notebooklm` with cosine distance. Each upload gets a UUID `notebookId`; a payload index on `metadata.notebookId` makes filtered search fast even as more documents are uploaded.
5. **Retrieval** — `/api/chat` embeds the question and runs Qdrant similarity search filtered by `notebookId`, top-`k=5`.
6. **Generation** — `gemini-2.5-flash` is invoked with a system instruction that **forbids outside knowledge**. Retrieved chunks are passed in the prompt with `[chunk N]` markers so the model can cite, and the user is told *exactly* what it cited via the collapsible "source chunk(s)" panel under each answer.

### Why answers stay grounded

- The system instruction explicitly prohibits using outside knowledge and tells the model to reply `I couldn't find that in the uploaded document.` if the answer isn't present.
- The model only sees the top-k retrieved chunks — never the full document, and never any other notebook's chunks (filter by `notebookId`).
- `temperature: 0.2` keeps output close to the source.
- Chunk citations are surfaced in the UI so a user can verify any claim against the original passage.

## Getting started locally

### 1. Prerequisites
- Node.js 20+
- A free Qdrant Cloud cluster — sign in at https://cloud.qdrant.io and create a 1-GB free-tier cluster. Copy the cluster URL and an API key.
- A Gemini API key — get one free at https://aistudio.google.com/app/apikey.

### 2. Install
```bash
npm install
```

### 3. Configure environment
Copy `.env.example` to `.env.local` and fill in:
```
GEMINI_API_KEY=...
QDRANT_URL=https://<your-cluster-id>.qdrant.io
QDRANT_API_KEY=<your-qdrant-api-key>
```

### 4. Run
```bash
npm run dev
```
Open http://localhost:3000, upload a file, and start asking questions.

## Deploy to Vercel

1. Push this repo to GitHub.
2. Import the repo at https://vercel.com/new.
3. In the Vercel project settings, add the three environment variables: `GEMINI_API_KEY`, `QDRANT_URL`, `QDRANT_API_KEY`.
4. Deploy. The default Hobby plan works — `maxDuration` is set to 60s on `/api/upload` to handle larger PDFs.

> Note: Vercel Hobby has a **4.5 MB request body limit**. For very large PDFs, deploy to Render instead (no body-size limit on the free tier).

## Project layout

```
app/
  layout.tsx            Root layout
  page.tsx              Upload + chat UI (client component)
  globals.css           Styles
  api/
    upload/route.ts     PDF/TXT → chunks → Qdrant
    chat/route.ts       question → retrieved chunks → LLM answer
lib/
  qdrant.ts             Qdrant client, collection bootstrap, payload index
  rag.ts                Chunking, embedding, indexing, retrieval
```

## Tech choices

| Concern        | Choice                                             | Why |
|----------------|----------------------------------------------------|-----|
| Framework      | Next.js 14 App Router                              | Single deploy target, Node runtime for API routes |
| Vector DB      | Qdrant Cloud                                       | Free tier, payload filtering, fast cosine search |
| Embeddings     | Gemini `text-embedding-004` (768-dim)              | Free quota on the Gemini API, strong recall |
| LLM            | Gemini `gemini-2.5-flash`                          | Free quota on the Gemini API, fast and grounded |
| Chunking       | `RecursiveCharacterTextSplitter`, 1000/200         | Preserves paragraph and sentence boundaries |
| PDF parsing    | `pdf-parse` (deep import)                          | No native binaries, works on serverless |
| Notebook scope | Single collection + `notebookId` payload index     | Constant-time isolation between uploads, no per-upload collection-creation latency |

> Switching embedding models? The Qdrant collection is created with a fixed dimension (768 for `text-embedding-004`). If you change to a different-dimension embedding model, delete the `notebooklm` collection from your Qdrant Cloud dashboard before re-indexing.
