"use client";

import { useActionState } from "react";
import { createWorkspaceAction } from "@/actions/workspace";
import { Field } from "@/components/forms/field";
import { FormMessage, SubmitButton } from "@/components/forms/submit-button";
import type { FormState } from "@/lib/form-state";

export function CreateWorkspaceForm() {
  const [state, action] = useActionState<FormState, FormData>(createWorkspaceAction, {});
  return (
    <form action={action} className="grid gap-5" noValidate>
      <FormMessage message={state.message} />
      <Field
        label="Company or team name"
        name="name"
        required
        autoComplete="organization"
        placeholder="Acme Cloud"
        hint="Your customers see this name in the chat."
        defaultValue={state.values?.name}
        errors={state.fieldErrors?.name}
      />
      <SubmitButton size="lg" className="h-10" pendingLabel="Creating workspace…">
        Create workspace
      </SubmitButton>
    </form>
  );
}
