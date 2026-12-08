"use client";

import { useActionState } from "react";
import { createTicketAction } from "@/actions/tickets";
import { Field } from "@/components/forms/field";
import { FormMessage, SubmitButton } from "@/components/forms/submit-button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

export function CustomerNewTicketForm() {
  const [state, action] = useActionState<FormState, FormData>(createTicketAction, {});
  return (
    <form action={action} className="grid gap-5" noValidate>
      <FormMessage message={state.message} />
      <Field
        label="What do you need help with?"
        name="subject"
        required
        placeholder="For example: Can't reset my password"
        defaultValue={state.values?.subject}
        errors={state.fieldErrors?.subject}
      />
      <div className="grid gap-1.5">
        <Label htmlFor="new-body">Details</Label>
        <Textarea
          id="new-body"
          name="body"
          rows={6}
          required
          defaultValue={state.values?.body}
          aria-invalid={state.fieldErrors?.body ? true : undefined}
          aria-describedby="new-body-hint"
          className="bg-card"
        />
        <p id="new-body-hint" className={state.fieldErrors?.body ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {state.fieldErrors?.body?.[0] ?? "Include anything that helps: what you tried, error messages, order numbers."}
        </p>
      </div>
      <SubmitButton size="lg" className="h-10 justify-self-start" pendingLabel="Sending…">
        Send
      </SubmitButton>
    </form>
  );
}
