import { LoaderCircle } from "lucide-react";
import type { DocumentStatus } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

export type DisplayStatus = DocumentStatus | "STALE_MODEL";

const STYLES: Record<DisplayStatus, { label: string; className: string }> = {
  READY: { label: "Ready", className: "bg-accent text-accent-foreground" },
  PROCESSING: { label: "Indexing", className: "bg-muted text-muted-foreground" },
  FAILED: { label: "Not indexed", className: "bg-destructive/10 text-destructive" },
  STALE_MODEL: { label: "Needs re-index", className: "bg-handoff-soft text-handoff-ink" },
};

/** READY documents embedded by a different model than the current one can't be searched. */
export function displayStatus(
  doc: { status: DocumentStatus; embeddingModel: string | null },
  currentModel: string | null,
): DisplayStatus {
  if (doc.status === "READY" && currentModel && doc.embeddingModel !== currentModel) return "STALE_MODEL";
  return doc.status;
}

export function DocumentStatusBadge({ status }: { status: DisplayStatus }) {
  const s = STYLES[status];
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap", s.className)}>
      {status === "PROCESSING" && <LoaderCircle className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />}
      {s.label}
    </span>
  );
}
