import { NextRequest, NextResponse } from "next/server";
import { v4 as uuid } from "uuid";
import { chunkText, indexDocuments } from "@/lib/rag";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function extractPdfText(buffer: Buffer): Promise<string> {
  // Deep import avoids the broken `index.js` shim that pdf-parse ships with,
  // which tries to read a bundled test PDF at module load.
  const mod = await import("pdf-parse/lib/pdf-parse.js");
  const pdf = (mod as unknown as { default: (b: Buffer) => Promise<{ text: string }> }).default;
  const data = await pdf(buffer);
  return data.text;
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const lower = file.name.toLowerCase();
    let text: string;

    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      text = await extractPdfText(buffer);
    } else if (lower.endsWith(".txt") || file.type.startsWith("text/")) {
      text = buffer.toString("utf-8");
    } else {
      return NextResponse.json(
        { error: "Only PDF and plain-text files are supported" },
        { status: 400 },
      );
    }

    if (!text || text.trim().length === 0) {
      return NextResponse.json(
        { error: "Could not extract any text from the file" },
        { status: 400 },
      );
    }

    const notebookId = uuid();
    const docs = await chunkText(text, {
      notebookId,
      source: file.name,
    });
    await indexDocuments(docs);

    return NextResponse.json({
      notebookId,
      filename: file.name,
      chunkCount: docs.length,
      characterCount: text.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    console.error("[upload]", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
