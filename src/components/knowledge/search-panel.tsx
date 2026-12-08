"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { LoaderCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api/client";
import { citationLocation, plainText } from "@/lib/knowledge/display";

type Hit = {
  chunkId: string;
  documentId: string;
  title: string;
  heading: string | null;
  pageNumber: number | null;
  content: string;
  score: number;
};

/**
 * "What would the AI read?" Runs the same retrieval the assistant uses and
 * shows the passages in rank order with their similarity, so admins can see
 * whether a question is covered before a customer asks it.
 */
export function SearchPanel({ disabledReason }: { disabledReason?: string }) {
  const ids = { input: useId(), status: useId() };
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (q.length < 2) return;
    setPending(true);
    setError(null);
    const result = await apiFetch<Hit[]>("/api/knowledge/search", { method: "POST", json: { query: q } });
    setPending(false);
    setAsked(q);
    if (result.ok) setHits(result.data);
    else {
      setHits(null);
      setError(result.message);
    }
  }

  return (
    <section aria-labelledby={`${ids.input}-heading`} className="rounded-xl border bg-card p-5">
      <h2 id={`${ids.input}-heading`} className="text-lg font-semibold">
        Ask the knowledge base
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Type a customer&apos;s question to see the passages the AI would read before answering.
      </p>

      <form onSubmit={submit} className="mt-4 flex gap-2" role="search">
        <label htmlFor={ids.input} className="sr-only">
          Question
        </label>
        <Input
          id={ids.input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="How long do refunds take?"
          maxLength={500}
          disabled={Boolean(disabledReason)}
          className="h-10 bg-background"
        />
        <Button type="submit" size="lg" className="h-10 shrink-0" disabled={pending || Boolean(disabledReason) || query.trim().length < 2}>
          {pending ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Search aria-hidden />}
          <span className="sr-only sm:not-sr-only">Search</span>
        </Button>
      </form>

      <div id={ids.status} aria-live="polite" className="mt-4">
        {disabledReason && <p className="text-sm text-muted-foreground">{disabledReason}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {hits && hits.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nothing indexed matches &ldquo;{asked}&rdquo;. The AI would hand this question to your team.
          </p>
        )}
        {hits && hits.length > 0 && (
          <ol className="grid grid-cols-1 gap-3">
            {hits.map((hit, i) => (
              <li key={hit.chunkId} className="rounded-lg border bg-background p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/knowledge/${hit.documentId}#chunk-${hit.chunkId}`}
                      className="font-medium underline-offset-4 outline-none hover:underline focus-visible:underline"
                    >
                      <span className="sr-only">Result {i + 1}: </span>
                      {hit.title}
                    </Link>
                    {citationLocation(hit.title, hit.heading, hit.pageNumber) && (
                      <p className="truncate text-xs text-muted-foreground">
                        {citationLocation(hit.title, hit.heading, hit.pageNumber)}
                      </p>
                    )}
                  </div>
                  <Similarity score={hit.score} />
                </div>
                <p className="mt-2 line-clamp-4 text-sm whitespace-pre-line text-muted-foreground">{plainText(hit.content)}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

function Similarity({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(1, score));
  return (
    <div className="flex shrink-0 items-center gap-2" title="Cosine similarity between the question and this passage">
      <span aria-hidden className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${clamped * 100}%` }} />
      </span>
      <span className="font-mono text-xs text-muted-foreground tabular-nums">
        <span className="sr-only">Similarity </span>
        {clamped.toFixed(2)}
      </span>
    </div>
  );
}
