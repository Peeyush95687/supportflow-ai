"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { changeRoleAction, removeMemberAction, revokeInviteAction } from "@/actions/workspace";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Role } from "@/generated/prisma/enums";
import type { FormState } from "@/lib/form-state";
import { ROLE_LABELS } from "@/lib/auth/permissions";

function report(result: FormState | undefined) {
  if (!result?.message) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

export function RoleSelect({
  membershipId,
  memberName,
  role,
  options,
}: {
  membershipId: string;
  memberName: string;
  role: Role;
  options: Role[];
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Select
      value={role}
      disabled={pending}
      onValueChange={(next) => startTransition(async () => report(await changeRoleAction(membershipId, next)))}
    >
      <SelectTrigger className="h-9! w-36 bg-card" aria-label={`Role for ${memberName}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((r) => (
          <SelectItem key={r} value={r}>
            {ROLE_LABELS[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function RemoveMemberButton({
  membershipId,
  memberName,
  isSelf,
  workspaceName,
}: {
  membershipId: string;
  memberName: string;
  isSelf: boolean;
  workspaceName: string;
}) {
  const [pending, startTransition] = useTransition();
  const verb = isSelf ? "Leave workspace" : "Remove";

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={pending}>
          {verb}
          {!isSelf && <span className="sr-only"> {memberName}</span>}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{isSelf ? `Leave ${workspaceName}?` : `Remove ${memberName}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {isSelf
              ? "You'll lose access right away. Someone will need to invite you again to come back."
              : `${memberName} loses access right away. Their open conversations go back to the unassigned queue.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => startTransition(async () => report(await removeMemberAction(membershipId)))}
          >
            {verb}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RevokeInviteButton({ invitationId, email }: { invitationId: string; email: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => startTransition(async () => report(await revokeInviteAction(invitationId)))}
    >
      Revoke<span className="sr-only"> invitation for {email}</span>
    </Button>
  );
}
