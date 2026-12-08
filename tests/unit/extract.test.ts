import { describe, expect, it } from "vitest";
import { chunkDocument } from "@/lib/knowledge/chunker";
import { extractSections } from "@/lib/knowledge/extract";
import { detectFileKind } from "@/lib/knowledge/file-types";
import { makePdf } from "../fixtures/pdf";

describe("extractSections (PDF)", () => {
  it("extracts text per page and chunks keep their page numbers", async () => {
    const bytes = makePdf([
      "Refunds are issued to the original payment method within five business days.",
      "Webhook signatures are an HMAC SHA-256 of the raw request body, hex encoded.",
    ]);
    expect(detectFileKind("policy.pdf", bytes)).toEqual({ ok: true, kind: "pdf" });

    const sections = await extractSections("pdf", bytes);
    expect(sections.map((s) => s.page)).toEqual([1, 2]);
    expect(sections[0].text).toContain("Refunds are issued");
    expect(sections[1].text).toContain("HMAC SHA-256");

    const chunks = chunkDocument(sections, "pdf");
    expect(chunks[0].pageNumber).toBe(1);
    expect(chunks.map((c) => c.content).join(" ")).toContain("raw request body");
  });

  it("rejects a PDF with no selectable text, like a scan", async () => {
    await expect(extractSections("pdf", makePdf([""]))).rejects.toThrow(/no selectable text/);
  });

  it("rejects a corrupt PDF with a readable message", async () => {
    await expect(extractSections("pdf", new TextEncoder().encode("%PDF-1.4\ngarbage"))).rejects.toThrow(/couldn't be read|no selectable text/);
  });

  it("decodes Markdown and text as UTF-8", async () => {
    const sections = await extractSections("markdown", new TextEncoder().encode("# Café\n\nNaïve résumé ✓"));
    expect(sections[0].text).toContain("Naïve résumé ✓");
  });
});
