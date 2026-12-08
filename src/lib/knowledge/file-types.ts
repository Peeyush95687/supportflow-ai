/**
 * What the knowledge base accepts. Detection uses the file's bytes as well as
 * its name: a renamed executable doesn't become a PDF by calling it .pdf.
 */

export type FileKind = "pdf" | "markdown" | "text";

/** Vercel rejects request bodies over 4.5 MB, so stay safely below it. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Bounds embedding cost and indexing time per document (~150 pages of prose). */
export const MAX_CHUNKS_PER_DOCUMENT = 400;

export const ACCEPTED_EXTENSIONS = [".pdf", ".md", ".markdown", ".txt"] as const;
export const ACCEPT_ATTRIBUTE = "application/pdf,text/markdown,text/plain,.pdf,.md,.markdown,.txt";

export const MIME_TYPES: Record<FileKind, string> = {
  pdf: "application/pdf",
  markdown: "text/markdown",
  text: "text/plain",
};

export const KIND_LABELS: Record<FileKind, string> = { pdf: "PDF", markdown: "Markdown", text: "Text" };

export type DetectResult = { ok: true; kind: FileKind } | { ok: false; reason: string };

const UNSUPPORTED = "Upload a PDF, Markdown (.md) or plain text (.txt) file.";

export function detectFileKind(fileName: string, bytes: Uint8Array): DetectResult {
  const name = fileName.toLowerCase();
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";

  if (bytes.byteLength === 0) return { ok: false, reason: "That file is empty." };
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: `Files can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` };
  }

  const isPdf = startsWith(bytes, "%PDF-");
  if (ext === ".pdf") return isPdf ? { ok: true, kind: "pdf" } : { ok: false, reason: "That file isn't a valid PDF." };
  if (isPdf) return { ok: false, reason: "That looks like a PDF. Give it a .pdf extension and try again." };

  if (ext === ".md" || ext === ".markdown" || ext === ".txt") {
    if (!isUtf8Text(bytes)) return { ok: false, reason: "That file isn't readable text. Save it as UTF-8 and try again." };
    return { ok: true, kind: ext === ".txt" ? "text" : "markdown" };
  }
  return { ok: false, reason: UNSUPPORTED };
}

function startsWith(bytes: Uint8Array, ascii: string) {
  if (bytes.byteLength < ascii.length) return false;
  for (let i = 0; i < ascii.length; i++) if (bytes[i] !== ascii.charCodeAt(i)) return false;
  return true;
}

/** Valid UTF-8 with no NUL bytes (binary files almost always contain some). */
function isUtf8Text(bytes: Uint8Array) {
  if (bytes.subarray(0, 8192).includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
