import "server-only";
import { ValidationError } from "@/lib/errors";
import type { Section } from "./chunker";
import type { FileKind } from "./file-types";

/** Cap on PDF pages read; longer files hit MAX_CHUNKS_PER_DOCUMENT anyway. */
const MAX_PDF_PAGES = 300;

/**
 * File bytes → text sections. PDFs keep one section per page so chunks know
 * which page they start on. Runs in the request: extraction errors (scanned
 * PDF, encrypted file) are reported straight back to the uploader.
 */
export async function extractSections(kind: FileKind, bytes: Uint8Array): Promise<Section[]> {
  if (kind !== "pdf") return [{ text: new TextDecoder("utf-8").decode(bytes) }];

  // unpdf ships a serverless build of PDF.js: no native dependencies, no canvas.
  const { getDocumentProxy, extractText } = await import("unpdf");
  let pages: string[];
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new ValidationError(`PDFs can have up to ${MAX_PDF_PAGES} pages. Split this one and upload the parts.`);
    }
    ({ text: pages } = await extractText(pdf, { mergePages: false }));
  } catch (error) {
    if (error instanceof ValidationError) throw error;
    const name = (error as { name?: string })?.name;
    if (name === "PasswordException") throw new ValidationError("That PDF is password-protected. Remove the password and try again.");
    throw new ValidationError("That PDF couldn't be read. It may be damaged; try exporting it again.");
  }

  const sections = pages.map((text, i) => ({ text, page: i + 1 }));
  const characters = sections.reduce((n, s) => n + s.text.trim().length, 0);
  if (characters < 50) {
    throw new ValidationError("That PDF has no selectable text. It's probably a scan; run it through OCR first.");
  }
  return sections;
}
