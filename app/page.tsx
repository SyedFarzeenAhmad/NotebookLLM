"use client";

import { useEffect, useRef, useState } from "react";

type Source = {
  chunkIndex?: number;
  source?: string;
  snippet: string;
};

type Message = {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
};

const STORAGE_KEY = "notebooklm.session";

export default function Home() {
  const [notebookId, setNotebookId] = useState<string | null>(null);
  const [filename, setFilename] = useState<string | null>(null);
  const [chunkCount, setChunkCount] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInput = useRef<HTMLInputElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const { id, name, chunks } = JSON.parse(saved);
        setNotebookId(id);
        setFilename(name);
        setChunkCount(chunks);
      } catch {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    }
  }, []);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, thinking]);

  async function handleUpload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setNotebookId(data.notebookId);
      setFilename(data.filename);
      setChunkCount(data.chunkCount);
      setMessages([]);
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ id: data.notebookId, name: data.filename, chunks: data.chunkCount }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleAsk() {
    if (!input.trim() || !notebookId || thinking) return;
    const question = input.trim();
    setInput("");
    setMessages((m) => [...m, { role: "user", content: question }]);
    setThinking(true);
    setError(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notebookId, question }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Chat failed");
      setMessages((m) => [
        ...m,
        { role: "assistant", content: data.answer, sources: data.sources },
      ]);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Chat failed";
      setError(message);
      setMessages((m) => [...m, { role: "assistant", content: `Error: ${message}` }]);
    } finally {
      setThinking(false);
    }
  }

  function handleReset() {
    setNotebookId(null);
    setFilename(null);
    setChunkCount(null);
    setMessages([]);
    setError(null);
    sessionStorage.removeItem(STORAGE_KEY);
  }

  return (
    <main className="container">
      <header className="hero">
        <h1>NotebookLM RAG</h1>
        <p className="subtitle">
          Upload a PDF or text file. Ask questions. Get answers grounded in your document.
        </p>
      </header>

      {!notebookId ? (
        <section className="upload-zone">
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.txt,application/pdf,text/plain"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUpload(f);
              e.target.value = "";
            }}
          />
          <button
            className="primary"
            onClick={() => fileInput.current?.click()}
            disabled={uploading}
          >
            {uploading ? "Indexing…" : "Choose a PDF or .txt file"}
          </button>
          {uploading && (
            <p className="hint">
              Chunking, embedding, and indexing — this can take 10–30 seconds for large PDFs.
            </p>
          )}
        </section>
      ) : (
        <>
          <section className="doc-card">
            <div>
              <strong>{filename}</strong>
              <span className="meta"> · {chunkCount} chunks indexed</span>
            </div>
            <button className="link" onClick={handleReset}>
              Upload a different file
            </button>
          </section>

          <section className="chat">
            {messages.length === 0 && (
              <div className="empty">
                Ask anything about <em>{filename}</em>.
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                <div className="bubble">{m.content}</div>
                {m.sources && m.sources.length > 0 && (
                  <details className="sources">
                    <summary>{m.sources.length} source chunk(s)</summary>
                    {m.sources.map((s, j) => (
                      <div key={j} className="source">
                        <span className="cite">[chunk {s.chunkIndex}]</span> {s.snippet}…
                      </div>
                    ))}
                  </details>
                )}
              </div>
            ))}
            {thinking && (
              <div className="msg assistant">
                <div className="bubble dim">Thinking…</div>
              </div>
            )}
            <div ref={chatEnd} />
          </section>

          <form
            className="input-row"
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
          >
            <input
              type="text"
              placeholder="Ask a question…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={thinking}
            />
            <button className="primary" type="submit" disabled={thinking || !input.trim()}>
              Send
            </button>
          </form>
        </>
      )}

      {error && <div className="error">{error}</div>}

      <footer className="footer">
        Built with Next.js · Qdrant · OpenAI · LangChain
      </footer>
    </main>
  );
}
