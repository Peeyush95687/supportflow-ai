import Link from "next/link";
import { Bot, FileText, Lock } from "lucide-react";
import type { FeedbackRating, MessageAuthorType } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { AnswerFeedback } from "./answer-feedback";

export type ConversationMessage = {
  id: string;
  body: string;
  authorType: MessageAuthorType;
  isInternal: boolean;
  sources: unknown;
  createdAt: Date;
  author: { id: string; name: string } | null;
  aiFeedback?: { rating: FeedbackRating }[];
};

/** Shape written by the AI service (see MessageSource). Older/seeded rows may lack fields. */
type Source = { n?: number; title?: string; documentId?: string; chunkId?: string; location?: string | null; snippet?: string };

const timeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function authorLabel(m: ConversationMessage, customerName: string) {
  switch (m.authorType) {
    case "CUSTOMER":
      return m.author?.name ?? customerName;
    case "AI":
      return "SupportFlow AI";
    case "SYSTEM":
      return "System";
    default:
      return m.author?.name ?? "Support team";
  }
}

/**
 * The thread. "perspective" decides which side is "us": staff see their team's
 * messages on the right; customers see their own on the right.
 *
 * `rateableMessageId` is the AI answer the customer may still rate (the latest
 * one with sources, unrated, while the AI is still handling the ticket).
 */
export function Conversation({
  messages,
  customerName,
  perspective,
  ticketId,
  rateableMessageId,
  aiPending = false,
}: {
  messages: ConversationMessage[];
  customerName: string;
  perspective: "staff" | "customer";
  ticketId?: string;
  rateableMessageId?: string | null;
  aiPending?: boolean;
}) {
  return (
    <ol className="grid gap-5" aria-label="Conversation">
      {messages.map((m) => {
        const label = authorLabel(m, customerName);
        const time = (
          <time dateTime={m.createdAt.toISOString()} className="text-xs text-muted-foreground">
            {timeFormat.format(m.createdAt)}
          </time>
        );

        if (m.isInternal) {
          return (
            <li key={m.id} className="rounded-lg border border-dashed border-input bg-muted/60 px-4 py-3">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <Lock className="size-3.5 text-muted-foreground" aria-hidden />
                <span className="font-medium">{label}</span>
                <span className="text-muted-foreground">added an internal note</span>
                {time}
              </p>
              <p className="mt-2 text-[0.95rem] leading-relaxed whitespace-pre-wrap">{m.body}</p>
            </li>
          );
        }

        const ours = perspective === "staff" ? m.authorType !== "CUSTOMER" : m.authorType === "CUSTOMER";
        const sources = Array.isArray(m.sources) ? (m.sources as Source[]) : [];
        const rating = m.aiFeedback?.[0]?.rating;

        return (
          <li key={m.id} className={cn("flex flex-col gap-1.5", ours ? "items-end" : "items-start")}>
            <p className={cn("flex items-center gap-2 text-sm", ours && "flex-row-reverse")}>
              {m.authorType === "AI" && <Bot className="size-4 text-primary" aria-hidden />}
              <span className="font-medium">{label}</span>
              {time}
            </p>
            <div
              className={cn(
                "max-w-[min(42rem,92%)] rounded-2xl px-4 py-3 text-[0.95rem] leading-relaxed break-words",
                ours ? "rounded-tr-md" : "rounded-tl-md",
                m.authorType === "AI"
                  ? "border border-primary/25 bg-accent/60"
                  : ours
                    ? "bg-ink-panel text-white"
                    : "border bg-card",
              )}
            >
              <p className="whitespace-pre-wrap">{m.body}</p>
              {sources.length > 0 && (
                <div className="mt-3 border-t border-primary/15 pt-2.5">
                  <p className="text-xs font-medium text-accent-foreground">Sources</p>
                  <ol className="mt-1.5 grid gap-1">
                    {sources.map((s, i) => (
                      <li key={s.chunkId ?? s.documentId ?? i} className="flex items-start gap-2 text-xs">
                        <span className="mt-px font-mono text-accent-foreground">[{s.n ?? i + 1}]</span>
                        <FileText className="mt-0.5 size-3.5 shrink-0 text-accent-foreground" aria-hidden />
                        <SourceLabel source={s} linked={perspective === "staff"} />
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
            {rating && (
              <p className="text-xs text-muted-foreground">
                {perspective === "customer"
                  ? rating === "HELPFUL" ? "You marked this as solved." : "You asked for a person."
                  : rating === "HELPFUL" ? "Customer: this solved it" : "Customer: needed a person"}
              </p>
            )}
            {perspective === "customer" && ticketId && m.id === rateableMessageId && (
              <AnswerFeedback ticketId={ticketId} messageId={m.id} />
            )}
          </li>
        );
      })}
      {aiPending && (
        <li className="flex flex-col items-start gap-1.5" aria-live="polite">
          <p className="flex items-center gap-2 text-sm">
            <Bot className="size-4 text-primary" aria-hidden />
            <span className="font-medium">SupportFlow AI</span>
          </p>
          <p className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-primary/25 bg-accent/60 px-4 py-3 text-sm text-accent-foreground">
            <span aria-hidden className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="size-1.5 animate-pulse rounded-full bg-primary motion-reduce:animate-none"
                  style={{ animationDelay: `${i * 150}ms` }}
                />
              ))}
            </span>
            {perspective === "customer" ? "Looking through our help articles…" : "The AI is drafting a reply…"}
          </p>
        </li>
      )}
    </ol>
  );
}

function SourceLabel({ source, linked }: { source: Source; linked: boolean }) {
  const text = (
    <>
      <span className="font-medium text-foreground">{source.title ?? "Help article"}</span>
      {source.location && <span className="text-muted-foreground">, {source.location}</span>}
    </>
  );
  if (linked && source.documentId) {
    return (
      <Link
        href={`/knowledge/${source.documentId}${source.chunkId ? `#chunk-${source.chunkId}` : ""}`}
        className="underline-offset-4 outline-none hover:underline focus-visible:underline"
      >
        {text}
      </Link>
    );
  }
  return <span>{text}</span>;
}
