"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { inviteMemberAction, type InviteState } from "@/actions/workspace";
import { Field } from "@/components/forms/field";
import { FormMessage, SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Role } from "@/generated/prisma/enums";
import { ROLE_LABELS } from "@/lib/auth/permissions";

const ROLE_HINTS: Record<Role, string> = {
  OWNER: "Full control, including billing and deleting the workspace",
  ADMIN: "Manages the team, settings and knowledge base",
  AGENT: "Answers and manages conversations",
  CUSTOMER: "Can open conversations and see their own",
};

export function InviteForm({ roles }: { roles: Role[] }) {
  const [state, action] = useActionState<InviteState, FormData>(inviteMemberAction, {});
  const [role, setRole] = useState<Role>(roles.includes("AGENT") ? "AGENT" : roles[0]);

  return (
    <div>
      <form action={action} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-start" noValidate>
        <Field
          label="Email address"
          name="email"
          type="email"
          autoComplete="off"
          required
          defaultValue={state.ok ? "" : state.values?.email}
          errors={state.fieldErrors?.email}
          key={state.inviteUrl /* clear after success */}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="invite-role">Role</Label>
          <input type="hidden" name="role" value={role} />
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger id="invite-role" className="h-10! w-full bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roles.map((r) => (
                <SelectItem key={r} value={r}>
                  {ROLE_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <SubmitButton size="lg" className="h-10 sm:mt-[1.375rem]" pendingLabel="Creating…">
          Create invite link
        </SubmitButton>
      </form>
      <p className="mt-2 text-sm text-muted-foreground">{ROLE_HINTS[role]}.</p>

      <div className="mt-4 grid gap-3">
        <FormMessage message={state.message} ok={state.ok} />
        {state.inviteUrl && <InviteLink url={state.inviteUrl} />}
      </div>
    </div>
  );
}

function InviteLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm font-medium">Send this link to them</p>
      <p className="mt-1 text-sm text-muted-foreground">
        It works once, for that email address only, and expires in 7 days. It won&apos;t be shown again.
      </p>
      <div className="mt-3 flex gap-2">
        <input
          readOnly
          value={url}
          aria-label="Invitation link"
          onFocus={(e) => e.currentTarget.select()}
          className="h-10 min-w-0 flex-1 rounded-md border bg-muted px-3 font-mono text-sm"
        />
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-10"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
    </div>
  );
}
