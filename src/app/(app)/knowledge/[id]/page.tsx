import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { ListSkeleton } from "@/components/layout/skeletons";
import { DeleteDocumentButton, ReindexButton } from "@/components/knowledge/document-actions";
import { DocumentStatusBadge, displayStatus } from "@/components/knowledge/document-status";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { embeddingSetup } from "@/lib/ai";
import { can } from "@/lib/auth/permissions";
import { NotFoundError } from "@/lib/errors";
import { formatRelative } from "@/lib/format";
import { plainText, sectionLabel } from "@/lib/knowledge/display";
import { formatBytes } from "@/lib/knowledge/file-types";
import { requireTenantPage } from "@/lib/tenant/context";
import { documentId as documentIdSchema } from "@/lib/validation/knowledge";
import { getDocument } from "@/services/knowledge.service";

export const metadata: Metadata = { title: "Document" };

export default function DocumentPage({ params }: PageProps<"/knowledge/[id]">) {
  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/knowledge"
        className="inline-flex h-9 items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Knowledge base
      </Link>
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <DocumentDetail params={params} />
      </Suspense>
    </div>
  );
}

async function DocumentDetail({ params }: Pick<PageProps<"/knowledge/[id]">, "params">) {
  const ctx = await requireTenantPage({ permission: "knowledge:read" });
  const parsed = documentIdSchema.safeParse((await params).id);
  if (!parsed.success) notFound();
  const doc = await getDocument(ctx, parsed.data).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });

  const setup = embeddingSetup();
  const status = displayStatus(doc, setup.state === "ready" ? setup.providerId : null);
  const manage = can(ctx.role, "knowledge:manage");
  const tokens = doc.chunks.reduce((n, c) => n + c.tokenEstimate, 0);

  return (
    <>
      <AutoRefresh active={doc.indexing} />
      <header className="mt-3 mb-8">
        <h1 className="text-2xl leading-tight font-semibold text-balance sm:text-3xl">{doc.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {doc.fileName}, {formatBytes(doc.sizeBytes)}, added {formatRelative(doc.createdAt)}
          {doc.uploadedBy ? ` by ${doc.uploadedBy.name}` : ""}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <DocumentStatusBadge status={status} />
          {manage && setup.state === "ready" && !doc.indexing && (
            <ReindexButton documentId={doc.id} label={status === "READY" ? "Re-index" : "Retry"} />
          )}
          {manage && <DeleteDocumentButton documentId={doc.id} title={doc.title} />}
        </div>
        {status === "FAILED" && doc.error && <p className="mt-3 text-sm text-destructive">{doc.error}</p>}
        {status === "STALE_MODEL" && (
          <p className="mt-3 text-sm text-muted-foreground">
            Indexed with a different embedding model, so search skips it until it&apos;s re-indexed.
          </p>
        )}
      </header>

      <section aria-labelledby="passages-heading">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="passages-heading" className="text-lg font-semibold">
            Passages
          </h2>
          <p className="text-sm text-muted-foreground">
            {doc.chunks.length} passages, about {tokens.toLocaleString("en")} tokens
          </p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          The AI retrieves these individually, so each one should make sense on its own.
        </p>
        <ol className="mt-4 grid gap-3">
          {doc.chunks.map((chunk) => (
            <li key={chunk.id} id={`chunk-${chunk.id}`} className="scroll-mt-8 rounded-xl border bg-card p-4 target:ring-3 target:ring-ring/40">
              <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                <span className="font-mono">#{chunk.index + 1}</span>
                {sectionLabel(doc.title, chunk.heading) && (
                  <span className="font-medium text-foreground">{sectionLabel(doc.title, chunk.heading)}</span>
                )}
                {chunk.pageNumber && <span>page {chunk.pageNumber}</span>}
                <span>~{chunk.tokenEstimate} tokens</span>
              </p>
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-line">{plainText(chunk.content)}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
