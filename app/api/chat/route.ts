import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { retrieveChunks } from "@/lib/rag";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

const CHAT_MODEL = "gemini-2.5-flash";

const SYSTEM_PROMPT = `You are a study assistant that answers questions strictly using the provided document context.

Rules:
- Answer ONLY using information from the context below. Do not use outside knowledge.
- If the answer is not present in the context, say: "I couldn't find that in the uploaded document."
- Be concise. Use short paragraphs or bullet points when helpful.
- When you state a fact, cite the source chunk in square brackets like [chunk 3].
- Do not speculate or fabricate details.`;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const notebookId: unknown = body?.notebookId;
    const question: unknown = body?.question;

    if (typeof notebookId !== "string" || !notebookId) {
      return NextResponse.json({ error: "notebookId is required" }, { status: 400 });
    }
    if (typeof question !== "string" || !question.trim()) {
      return NextResponse.json({ error: "question is required" }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? "";
    if (!apiKey) {
      return NextResponse.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 });
    }

    const chunks = await retrieveChunks(question, notebookId, 5);
    if (chunks.length === 0) {
      return NextResponse.json({
        answer:
          "I couldn't find anything in the uploaded document for this notebook. Try uploading the file again.",
        sources: [],
      });
    }

    const context = chunks
      .map((c, i) => {
        const idx = (c.metadata as { chunkIndex?: number }).chunkIndex ?? i;
        return `[chunk ${idx}]\n${c.pageContent}`;
      })
      .join("\n\n---\n\n");

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: CHAT_MODEL,
      contents: `Context:\n${context}\n\n---\n\nQuestion: ${question}`,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.2,
      },
    });

    const answer = response.text ?? "";

    return NextResponse.json({
      answer,
      sources: chunks.map((c) => {
        const meta = c.metadata as { chunkIndex?: number; source?: string };
        return {
          chunkIndex: meta.chunkIndex,
          source: meta.source,
          snippet: c.pageContent.slice(0, 240),
        };
      }),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Chat failed";
    console.error("[chat]", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
