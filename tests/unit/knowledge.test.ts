import { describe, expect, it } from "vitest";
import {
  EMBEDDING_DIMENSIONS,
  createEmbeddingProvider,
  lexicalEmbedding,
  normalize,
  toVectorLiteral,
} from "@/lib/ai/embeddings";
import {
  CHUNK_MAX_CHARS,
  CHUNK_OVERLAP_CHARS,
  chunkDocument,
  normalizeText,
} from "@/lib/knowledge/chunker";
import { MAX_UPLOAD_BYTES, detectFileKind } from "@/lib/knowledge/file-types";

const enc = (s: string) => new TextEncoder().encode(s);
const sentence = (i: number) => `Sentence number ${i} explains one small detail about the refund policy.`;
const paragraph = (from: number, count: number) => Array.from({ length: count }, (_, i) => sentence(from + i)).join(" ");
const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

describe("detectFileKind", () => {
  it("accepts PDF, Markdown and text by content and extension", () => {
    expect(detectFileKind("guide.pdf", enc("%PDF-1.7 ..."))).toEqual({ ok: true, kind: "pdf" });
    expect(detectFileKind("faq.md", enc("# FAQ"))).toEqual({ ok: true, kind: "markdown" });
    expect(detectFileKind("notes.TXT", enc("hello"))).toEqual({ ok: true, kind: "text" });
  });
  it("rejects a file whose bytes don't match its extension", () => {
    expect(detectFileKind("invoice.pdf", enc("MZ\x90\x00 not a pdf")).ok).toBe(false);
    expect(detectFileKind("readme.txt", new Uint8Array([0x4d, 0x5a, 0x00, 0x01])).ok).toBe(false);
  });
  it("rejects unsupported types, empty and oversized files", () => {
    expect(detectFileKind("slides.pptx", enc("PK..")).ok).toBe(false);
    expect(detectFileKind("empty.txt", new Uint8Array()).ok).toBe(false);
    expect(detectFileKind("big.txt", new Uint8Array(MAX_UPLOAD_BYTES + 1).fill(97)).ok).toBe(false);
  });
});

describe("normalizeText", () => {
  it("strips NUL and control characters Postgres rejects, keeps newlines", () => {
    expect(normalizeText("﻿a\u0000b\r\nc\n\n\n\nd\u0007")).toBe("ab\nc\n\nd");
  });
});

describe("chunkDocument", () => {
  it("keeps a short document in one chunk with its heading", () => {
    const chunks = chunkDocument([{ text: "# Billing\n\n## Refunds\n\nRefunds take 5 days." }], "markdown");
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ index: 0, heading: "Billing › Refunds", content: "Refunds take 5 days." });
  });

  it("never exceeds the maximum size (plus overlap) and drops no text", () => {
    const text = Array.from({ length: 40 }, (_, i) => paragraph(i * 4, 4)).join("\n\n");
    const chunks = chunkDocument([{ text }], "text");
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(CHUNK_MAX_CHARS + CHUNK_OVERLAP_CHARS);
    const joined = chunks.map((c) => c.content).join(" ");
    for (let i = 0; i < 160; i++) expect(joined).toContain(sentence(i));
  });

  it("repeats the end of the previous chunk at the start of the next (overlap)", () => {
    const text = Array.from({ length: 12 }, (_, i) => paragraph(i * 4, 4)).join("\n\n");
    const [first, second] = chunkDocument([{ text }], "text");
    // The second chunk opens with whole sentences from the end of the first.
    const opening = second.content.split("\n\n")[0];
    const lastSentence = first.content.split(/(?<=\.)\s+/).at(-1)!;
    expect(opening.length).toBeLessThanOrEqual(CHUNK_OVERLAP_CHARS);
    expect(first.content.endsWith(opening)).toBe(true);
    expect(opening.endsWith(lastSentence)).toBe(true);
  });

  it("splits a single huge paragraph at sentence boundaries", () => {
    const chunks = chunkDocument([{ text: paragraph(0, 120) }], "text");
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) expect(c.content.trim().endsWith(".")).toBe(true);
  });

  it("hard-splits text with no sentence breaks at all", () => {
    const chunks = chunkDocument([{ text: "word ".repeat(2000) }], "text");
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(CHUNK_MAX_CHARS + CHUNK_OVERLAP_CHARS);
  });

  it("starts a new chunk at a new top-level section", () => {
    const md = `# Billing\n\n${paragraph(0, 6)}\n\n# Security\n\n${paragraph(100, 6)}`;
    const chunks = chunkDocument([{ text: md }], "markdown");
    expect(chunks.map((c) => c.heading)).toEqual(["Billing", "Security"]);
    expect(chunks[1].content).not.toContain(sentence(0));
  });

  it("doesn't treat # inside a code fence as a heading", () => {
    const md = "# Setup\n\n```bash\n# install deps\nnpm install\n```\n\nThen run it.";
    const chunks = chunkDocument([{ text: md }], "markdown");
    expect(chunks.every((c) => c.heading === "Setup")).toBe(true);
    expect(chunks[0].content).toContain("# install deps");
  });

  it("records the PDF page each chunk starts on", () => {
    const pages = [1, 2, 3].map((page) => ({ text: paragraph(page * 100, 20), page }));
    const chunks = chunkDocument(pages, "pdf");
    expect(chunks[0].pageNumber).toBe(1);
    expect(chunks.at(-1)!.pageNumber).toBe(3);
  });

  it("returns nothing for whitespace-only input", () => {
    expect(chunkDocument([{ text: " \n\n \t" }], "text")).toEqual([]);
  });
});

describe("embeddings", () => {
  it("normalize produces a unit vector", () => {
    const v = normalize([3, 4]);
    expect(v[0]).toBeCloseTo(0.6);
    expect(Math.hypot(...v)).toBeCloseTo(1);
  });

  it("toVectorLiteral enforces the column's dimensions", () => {
    expect(toVectorLiteral(new Array(EMBEDDING_DIMENSIONS).fill(0.5)).startsWith("[0.5,0.5")).toBe(true);
    expect(() => toVectorLiteral([1, 2, 3])).toThrow();
  });

  it("lexical embeddings rank word overlap above unrelated text", () => {
    const q = lexicalEmbedding("How do I get a refund?");
    const related = lexicalEmbedding("Refunds are issued within 5 business days of a request.");
    const unrelated = lexicalEmbedding("Webhook signatures use HMAC SHA-256 over the raw body.");
    expect(q).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(cosine(q, related)).toBeGreaterThan(cosine(q, unrelated));
  });

  it("Gemini without an API key means no provider, never a silent fallback", () => {
    expect(createEmbeddingProvider({ provider: "gemini", model: "gemini-embedding-001" })).toBeNull();
    expect(createEmbeddingProvider({ provider: "offline", model: "x" })?.id).toBe("lexical:v1");
  });
});

describe("display helpers", () => {
  it("drops the document title from a section path", async () => {
    const { sectionLabel, citationLocation } = await import("@/lib/knowledge/display");
    expect(sectionLabel("Billing", "Billing › Refunds")).toBe("Refunds");
    expect(sectionLabel("Billing", "Billing")).toBeNull();
    expect(sectionLabel("Billing", "Other › Part")).toBe("Other › Part");
    expect(citationLocation("Guide", "Guide › Setup", 3)).toBe("Setup, page 3");
    expect(citationLocation("Guide", null, null)).toBeNull();
  });
  it("strips inline Markdown for display", async () => {
    const { plainText } = await import("@/lib/knowledge/display");
    expect(plainText("Go to **Settings → Billing** and click `Export` or [the docs](https://x.y).")).toBe(
      "Go to Settings → Billing and click Export or the docs.",
    );
    expect(plainText("use snake_case_names and 2 * 3 * 4")).toBe("use snake_case_names and 2 * 3 * 4");
  });
});
