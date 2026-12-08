"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/(auth)/actions";
import { Field } from "@/components/forms/field";
import { FormMessage, SubmitButton } from "@/components/forms/submit-button";
import type { FormState } from "@/lib/form-state";

export function LoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const [state, action] = useActionState<FormState, FormData>(loginAction, {});

  return (
    <form action={action} className="grid gap-5" noValidate>
      <input type="hidden" name="callbackUrl" value={callbackUrl ?? ""} />
      <FormMessage message={state.message} />
      <Field
        label="Work email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.values?.email}
        errors={state.fieldErrors?.email}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        errors={state.fieldErrors?.password}
      />
      <SubmitButton size="lg" className="h-10" pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}
