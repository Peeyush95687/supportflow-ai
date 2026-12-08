"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, ThumbsUp, UserRound } from "lucide-react";
import { rateAnswerAction } from "@/actions/tickets";
import { Button } from "@/components/ui/button";

/** Under the assistant's latest answer, for the customer only. */
export function AnswerFeedback({ ticketId, messageId }: { ticketId: string; messageId: string }) {
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState<"HELPFUL" | "NOT_HELPFUL" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function rate(rating: "HELPFUL" | "NOT_HELPFUL") {
    setChoice(rating);
    setError(null);
    startTransition(async () => {
      const result = await rateAnswerAction(ticketId, messageId, rating);
      if (!result.ok) {
        setChoice(null);
        setError(result.message ?? "That didn't go through. Try again.");
      }
    });
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-2" role="group" aria-label="Did this answer your question?">
      <span className="text-sm text-muted-foreground">Did this answer your question?</span>
      <Button type="button" variant="outline" size="sm" className="h-8 bg-card" disabled={pending} onClick={() => rate("HELPFUL")}>
        {pending && choice === "HELPFUL" ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden /> : <ThumbsUp aria-hidden />}
        Yes, that solved it
      </Button>
      <Button type="button" variant="outline" size="sm" className="h-8 bg-card" disabled={pending} onClick={() => rate("NOT_HELPFUL")}>
        {pending && choice === "NOT_HELPFUL" ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden /> : <UserRound aria-hidden />}
        I need a person
      </Button>
      {error && (
        <span role="alert" className="w-full text-sm text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
