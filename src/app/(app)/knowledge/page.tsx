import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/layout/skeletons";
import { ArticleDialog } from "@/components/knowledge/article-dialog";
import { ReindexButton } from "@/components/knowledge/document-actions";
import { DocumentStatusBadge, displayStatus } from "@/components/knowledge/document-status";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { SearchPanel } from "@/components/knowledge/search-panel";
import { UploadDialog } from "@/components/knowledge/upload-dialog";
import { embeddingSetup } from "@/lib/ai";
import { can } from "@/lib/auth/permissions";
import { formatRelative } from "@/lib/format";
import { KIND_LABELS, formatBytes } from "@/lib/knowledge/file-types";
import { requireTenantPage } from "@/lib/tenant/context";
import { listDocuments } from "@/services/knowledge.service";

export const metadata: Metadata = { title: "Knowledge base" };

export default function KnowledgePage() {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<KnowledgeSkeleton />}>
        <Knowledge />
      </Suspense>
    </div>
  );
}

const kindOf = (mime: string) =>
  mime === "application/pdf" ? KIND_LABELS.pdf : mime === "text/markdown" ? KIND_LABELS.markdown : KIND_LABELS.text;

async function Knowledge() {
  const ctx = await requireTenantPage({ permission: "knowledge:read" });
  const documents = await listDocuments(ctx);
  const setup = embeddingSetup();
  const manage = can(ctx.role, "knowledge:manage");
  const currentModel = setup.state === "ready" ? setup.providerId : null;
  const indexing = documents.some((d) => d.indexing);
  const ready = documents.filter((d) => displayStatus(d, currentModel) === "READY").length;

  return (
    <>
      <AutoRefresh active={indexing} />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(1.9rem,3vw,2.6rem)] leading-tight font-semibold">Knowledge base</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">
            What the AI reads before it answers.{" "}
            {documents.length === 0
              ? "Nothing here yet."
              : `${documents.length} ${documents.length === 1 ? "document" : "documents"}, ${ready} ready to use.`}
          </p>
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            <ArticleDialog />
            <UploadDialog />
          </div>
        )}
      </header>

      {setup.state === "missing-key" && (
        <div role="status" className="mt-6 rounded-xl bg-handoff-soft px-5 py-4 text-handoff-ink">
          <p className="font-medium">Indexing is paused</p>
          <p className="mt-1 text-sm">
            The server has no <code className="font-mono">GEMINI_API_KEY</code>. Documents you add are saved and split into
            passages now; once the key is set, use Retry to index them.
          </p>
        </div>
      )}
      {setup.state === "ready" && setup.offline && (
        <p role="status" className="mt-6 text-sm text-muted-foreground">
          Offline mode (<code className="font-mono">AI_PROVIDER=offline</code>): search matches words, not meaning, and answers quote the top passage.
        </p>
      )}

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section aria-label="Documents">
          {documents.length === 0 ? (
            <div className="rounded-xl border border-dashed px-6 py-14 text-center">
              <p className="font-medium">Teach the AI about your product</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                {manage
                  ? "Upload help articles, policies or product docs, or write a quick article. The AI only answers from what's here."
                  : "An owner or admin can add help articles and policies here. The AI only answers from what's here."}
              </p>
            </div>
          ) : (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {documents.map((doc) => {
                const status = displayStatus(doc, currentModel);
                const canRetry = manage && setup.state === "ready" && (status === "FAILED" || status === "STALE_MODEL" || doc.stuck);
                return (
                  <li key={doc.id} className="relative grid gap-2 px-5 py-4 hover:bg-muted/50 has-[a:focus-visible]:bg-muted/50 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="min-w-0">
                      <Link
                        href={`/knowledge/${doc.id}`}
                        className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                      >
                        {doc.title}
                      </Link>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {kindOf(doc.mimeType)}, {formatBytes(doc.sizeBytes)}, {doc.chunkCount}{" "}
                        {doc.chunkCount === 1 ? "passage" : "passages"}
                        <span className="hidden sm:inline">
                          {" "}
                          · added {formatRelative(doc.createdAt)}
                          {doc.uploadedBy ? ` by ${doc.uploadedBy.name}` : ""}
                        </span>
                      </p>
                      {status === "FAILED" && doc.error && <p className="mt-1 text-sm text-destructive">{doc.error}</p>}
                      {doc.stuck && <p className="mt-1 text-sm text-muted-foreground">Indexing seems stuck. Retry to start it again.</p>}
                    </div>
                    <div className="relative z-10 flex flex-wrap items-center gap-2 sm:justify-end">
                      {canRetry && (
                        <ReindexButton documentId={doc.id} label={status === "STALE_MODEL" ? "Re-index" : "Retry"} />
                      )}
                      <DocumentStatusBadge status={status} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="lg:sticky lg:top-8">
          <SearchPanel
            disabledReason={
              setup.state === "missing-key"
                ? "Search turns on once the server has a GEMINI_API_KEY."
                : ready === 0
                  ? documents.length === 0
                    ? "Add a document first, then try a question here."
                    : undefined
                  : undefined
            }
          />
        </div>
      </div>
    </>
  );
}

function KnowledgeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading knowledge base">
      <h1 className="text-[clamp(1.9rem,3vw,2.6rem)] leading-tight font-semibold">Knowledge base</h1>
      <div className="mt-16">
        <ListSkeleton rows={4} />
      </div>
    </div>
  );
}
