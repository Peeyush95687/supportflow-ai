"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Lock, Send } from "lucide-react";
import { replyAction } from "@/actions/tickets";
import { FormMessage, SubmitButton } from "@/components/forms/submit-button";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";

type Mode = "reply" | "note";

export function ReplyComposer({
  ticketId,
  canAddNotes,
  closed,
  customerName,
}: {
  ticketId: string;
  canAddNotes: boolean;
  closed: boolean;
  customerName?: string;
}) {
  const [mode, setMode] = useState<Mode>(closed && canAddNotes ? "note" : "reply");
  const [state, action] = useActionState<FormState, FormData>(replyAction.bind(null, ticketId), {});
  const formRef = useRef<HTMLFormElement>(null);
  const isNote = mode === "note";

  // Clear the box after a successful send.
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  if (closed && !canAddNotes) {
    return (
      <p className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
        This conversation is closed. Start a new one if you need more help.
      </p>
    );
  }

  return (
    <form
      ref={formRef}
      action={action}
      className={cn(
        "rounded-xl border bg-card p-3 focus-within:ring-3 focus-within:ring-ring/30",
        isNote && "border-dashed bg-muted/60",
      )}
    >
      {canAddNotes && (
        <div role="radiogroup" aria-label="Message type" className="mb-2 inline-flex rounded-lg bg-muted p-0.5 text-sm">
          {(["reply", "note"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              disabled={m === "reply" && closed}
              onClick={() => setMode(m)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
                mode === m && "bg-card font-medium text-foreground shadow-[0_1px_2px_rgb(21_33_43/0.08)]",
              )}
            >
              {m === "note" && <Lock className="size-3.5" aria-hidden />}
              {m === "reply" ? "Reply to customer" : "Internal note"}
            </button>
          ))}
        </div>
      )}
      <input type="hidden" name="internal" value={String(isNote)} />
      <label htmlFor={`composer-${ticketId}`} className="sr-only">
        {isNote ? "Internal note" : "Message"}
      </label>
      <Textarea
        id={`composer-${ticketId}`}
        name="body"
        required
        rows={4}
        defaultValue={state.ok ? "" : state.values?.body}
        placeholder={
          isNote
            ? "Only your team can see this."
            : customerName
              ? `Write to ${customerName}…`
              : "Write a message…"
        }
        aria-invalid={state.fieldErrors?.body ? true : undefined}
        className="min-h-24 resize-y border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            formRef.current?.requestSubmit();
          }
        }}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {closed && canAddNotes ? "Closed: reopen the ticket to reply to the customer." : "Ctrl + Enter to send"}
        </p>
        <SubmitButton size="lg" className="h-9" pendingLabel="Sending…">
          {isNote ? <Lock aria-hidden /> : <Send aria-hidden />}
          {isNote ? "Add note" : "Send reply"}
        </SubmitButton>
      </div>
      {!state.ok && (
        <div className="mt-2">
          <FormMessage message={state.fieldErrors?.body?.[0] ?? state.message} />
        </div>
      )}
    </form>
  );
}
