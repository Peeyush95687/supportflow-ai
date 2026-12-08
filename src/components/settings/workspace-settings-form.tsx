"use client";

import { useActionState, useState } from "react";
import { updateWorkspaceAction } from "@/actions/workspace";
import { Field } from "@/components/forms/field";
import { FormMessage, SubmitButton } from "@/components/forms/submit-button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { FormState } from "@/lib/form-state";

type Settings = { name: string; supportEmail: string | null; brandColor: string | null; aiEnabled: boolean };

export function WorkspaceSettingsForm({ settings }: { settings: Settings }) {
  const [state, action] = useActionState<FormState, FormData>(updateWorkspaceAction, {});
  const [aiEnabled, setAiEnabled] = useState(settings.aiEnabled);
  const [color, setColor] = useState(settings.brandColor ?? "#0B6B6B");

  return (
    <form action={action} className="grid max-w-xl gap-6" noValidate>
      <FormMessage message={state.message} ok={state.ok} />
      <Field
        label="Workspace name"
        name="name"
        required
        defaultValue={state.values?.name ?? settings.name}
        errors={state.fieldErrors?.name}
      />
      <Field
        label="Support email"
        name="supportEmail"
        type="email"
        hint="Shown to customers in the chat widget. Optional."
        defaultValue={state.values?.supportEmail ?? settings.supportEmail ?? ""}
        errors={state.fieldErrors?.supportEmail}
      />
      <div className="grid gap-1.5">
        <Label htmlFor="brandColor">Brand color</Label>
        <div className="flex items-center gap-3">
          <input
            type="color"
            aria-label="Pick brand color"
            value={color}
            onChange={(e) => setColor(e.target.value.toUpperCase())}
            className="size-10 cursor-pointer rounded-md border bg-card p-1"
          />
          <input
            id="brandColor"
            name="brandColor"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            aria-invalid={state.fieldErrors?.brandColor ? true : undefined}
            aria-describedby="brandColor-hint"
            className="h-10 w-32 rounded-md border bg-card px-3 font-mono text-sm aria-invalid:border-destructive"
          />
        </div>
        <p id="brandColor-hint" className={state.fieldErrors?.brandColor ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {state.fieldErrors?.brandColor?.[0] ?? "Used for your workspace icon and the customer chat."}
        </p>
      </div>
      <div className="flex items-start justify-between gap-6 rounded-lg border bg-card p-4">
        <div>
          <Label htmlFor="aiEnabled">AI answers</Label>
          <p id="aiEnabled-hint" className="mt-1 text-sm text-muted-foreground">
            Reply to customers from your knowledge base, and pass anything it can&apos;t answer to your team.
          </p>
        </div>
        <Switch
          id="aiEnabled"
          checked={aiEnabled}
          onCheckedChange={setAiEnabled}
          aria-describedby="aiEnabled-hint"
        />
        {aiEnabled && <input type="hidden" name="aiEnabled" value="on" />}
      </div>
      <div>
        <SubmitButton size="lg" className="h-10" pendingLabel="Saving…">
          Save changes
        </SubmitButton>
      </div>
    </form>
  );
}
