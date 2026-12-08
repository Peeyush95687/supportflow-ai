import type { FileKind } from "./file-types";

/**
 * Splits extracted text into retrieval chunks.
 *
 * - Paragraph-aware: chunks end at blank lines where possible, then sentences,
 *   and only split inside a sentence when one is longer than a whole chunk.
 * - Section-aware (Markdown): a new top-level section (# or ##) starts a new
 *   chunk, and every chunk records its heading path ("Billing › Refunds") so
 *   answers can cite where they came from.
 * - Overlapping: a chunk that continues the same section repeats the previous
 *   chunk's last sentence or two, so a fact split across the boundary is still
 *   retrievable from either side.
 *
 * Sizes are in characters; ~4 characters per token for English.
 */

export const CHUNK_TARGET_CHARS = 1500;
export const CHUNK_MAX_CHARS = 2000;
export const CHUNK_MIN_CHARS = 300;
export const CHUNK_OVERLAP_CHARS = 200;

export type Section = { text: string; page?: number };
export type Chunk = {
  index: number;
  content: string;
  heading: string | null;
  pageNumber: number | null;
  tokenEstimate: number;
};

type Block = { text: string; heading: string | null; level: number; page: number | null; startsSection: boolean };

export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** Removes characters Postgres or the embedding API reject, and tidies whitespace. */
export function normalizeText(text: string): string {
  return text
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    // NUL and other C0 controls except tab and newline.
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkDocument(sections: Section[], kind: FileKind): Chunk[] {
  const blocks = sections.flatMap((s) => toBlocks(normalizeText(s.text), kind, s.page ?? null));
  return pack(blocks.flatMap(splitOversized));
}

/* ---------- 1. Text → blocks (paragraphs with their heading path) ---------- */

function toBlocks(text: string, kind: FileKind, page: number | null): Block[] {
  if (!text) return [];
  const blocks: Block[] = [];
  const headings: string[] = []; // headings[level-1]
  let paragraph: string[] = [];
  let inFence = false;
  let sectionStart = false;
  let level = 0;

  const path = () => (headings.filter(Boolean).join(" › ") || null);
  const flush = () => {
    const body = paragraph.join("\n").trim();
    if (body) {
      blocks.push({ text: body, heading: path(), level, page, startsSection: sectionStart });
      sectionStart = false;
    }
    paragraph = [];
  };

  for (const line of text.split("\n")) {
    if (kind === "markdown" && /^\s*(```|~~~)/.test(line)) inFence = !inFence;

    const heading = kind === "markdown" && !inFence ? /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line) : null;
    if (heading) {
      flush();
      const depth = heading[1].length;
      headings.length = depth - 1;
      headings[depth - 1] = heading[2].replace(/[*_`]/g, "");
      level = depth;
      sectionStart = depth <= 2;
      continue;
    }
    if (!inFence && line.trim() === "") flush();
    else paragraph.push(line);
  }
  flush();
  return blocks;
}

/* ---------- 2. Blocks longer than a chunk → sentence-sized pieces ---------- */

const SENTENCE_END = /(?<=[.!?…])\s+(?=[\p{Lu}\p{N}"'(“])/u;

function splitOversized(block: Block): Block[] {
  if (block.text.length <= CHUNK_MAX_CHARS) return [block];
  const pieces: string[] = [];
  let current = "";
  for (const sentence of block.text.split(SENTENCE_END).flatMap(hardSplit)) {
    if (current && current.length + 1 + sentence.length > CHUNK_TARGET_CHARS) {
      pieces.push(current);
      current = sentence;
    } else current = current ? `${current} ${sentence}` : sentence;
  }
  if (current) pieces.push(current);
  return pieces.map((text, i) => ({ ...block, text, startsSection: block.startsSection && i === 0 }));
}

/** Last resort for a "sentence" longer than a chunk (tables, minified text): split on spaces. */
function hardSplit(sentence: string): string[] {
  if (sentence.length <= CHUNK_TARGET_CHARS) return [sentence];
  const out: string[] = [];
  let rest = sentence;
  while (rest.length > CHUNK_TARGET_CHARS) {
    let cut = rest.lastIndexOf(" ", CHUNK_TARGET_CHARS);
    if (cut < CHUNK_TARGET_CHARS / 2) cut = CHUNK_TARGET_CHARS;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/* ---------- 3. Pack blocks into chunks ---------- */

function pack(blocks: Block[]): Chunk[] {
  type Draft = { parts: string[]; heading: string | null; page: number | null };
  const drafts: Draft[] = [];
  let draft: Draft | null = null;
  const size = (d: Draft) => d.parts.reduce((n, p) => n + p.length + 2, 0);

  for (const block of blocks) {
    const newSection: boolean = block.startsSection && draft !== null && size(draft) >= CHUNK_MIN_CHARS;
    const tooBig: boolean = draft !== null && size(draft) + block.text.length > CHUNK_TARGET_CHARS;

    if (!draft || newSection || tooBig) {
      const carry: string | null = draft && !newSection && draft.heading === block.heading ? overlapTail(draft.parts.join("\n\n")) : null;
      if (draft) drafts.push(draft);
      draft = { parts: carry ? [carry] : [], heading: block.heading, page: block.page };
    }
    draft.parts.push(block.text);
  }
  if (draft) drafts.push(draft);

  // Fold a tiny trailing chunk into its predecessor when it fits.
  const last = drafts.at(-1);
  const prev = drafts.at(-2);
  if (last && prev && size(last) < CHUNK_MIN_CHARS && size(prev) + size(last) <= CHUNK_MAX_CHARS && prev.heading === last.heading) {
    prev.parts.push(...last.parts);
    drafts.pop();
  }

  return drafts.map((d, index) => {
    const content = d.parts.join("\n\n");
    return { index, content, heading: d.heading, pageNumber: d.page, tokenEstimate: estimateTokens(content) };
  });
}

/** The last whole sentences of `text`, up to CHUNK_OVERLAP_CHARS. */
function overlapTail(text: string): string | null {
  const sentences = text.split(SENTENCE_END);
  let tail = "";
  for (let i = sentences.length - 1; i >= 0; i--) {
    const next = tail ? `${sentences[i]} ${tail}` : sentences[i];
    if (next.length > CHUNK_OVERLAP_CHARS) break;
    tail = next;
  }
  return tail || null;
}
