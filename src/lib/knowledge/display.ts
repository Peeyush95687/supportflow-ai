/**
 * Display helpers for passages and citations. The stored text keeps its
 * Markdown (the AI reads it); people see it without the syntax.
 */

/** "Billing, invoices and refunds › Refunds" → "Refunds" when shown under that document's title. */
export function sectionLabel(title: string, heading: string | null): string | null {
  if (!heading) return null;
  if (heading === title) return null;
  const prefix = `${title} › `;
  return heading.startsWith(prefix) ? heading.slice(prefix.length) : heading;
}

/** Strips inline Markdown emphasis, code ticks and link syntax for plain display. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    // *word* / _word_: the markers must hug the text, so "2 * 3 * 4" survives.
    .replace(/(^|[^*\w])([*_])(?=\S)([^*_\n]+?)(?<=\S)\2(?=[^*\w]|$)/g, "$1$3")
    .replace(/`([^`]+)`/g, "$1");
}

/** "Refunds, page 4" style location for a citation. */
export function citationLocation(title: string, heading: string | null, pageNumber: number | null): string | null {
  return [sectionLabel(title, heading), pageNumber ? `page ${pageNumber}` : null].filter(Boolean).join(", ") || null;
}
