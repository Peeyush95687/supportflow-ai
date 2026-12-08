import type { Metadata } from "next";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/layout/skeletons";
import { InviteForm } from "@/components/team/invite-form";
import { RemoveMemberButton, RevokeInviteButton, RoleSelect } from "@/components/team/member-controls";
import { assignableRoles, can, canManageMember, ROLE_LABELS } from "@/lib/auth/permissions";
import { formatRelative } from "@/lib/format";
import { requireTenantPage } from "@/lib/tenant/context";
import { listPendingInvitations } from "@/services/invitation.service";
import { listMembers } from "@/services/membership.service";

export const metadata: Metadata = { title: "Team" };

export default function TeamPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-[clamp(1.9rem,3vw,2.6rem)] leading-tight font-semibold">Team</h1>
      <Suspense fallback={<ListSkeleton rows={5} />}>
        <TeamContent />
      </Suspense>
    </div>
  );
}

async function TeamContent() {
  const ctx = await requireTenantPage({ permission: "member:read" });
  const canInvite = can(ctx.role, "member:invite");
  const [members, invitations] = await Promise.all([
    listMembers(ctx),
    canInvite ? listPendingInvitations(ctx) : Promise.resolve([]),
  ]);
  const roleOptions = assignableRoles(ctx.role);

  return (
    <>
      <p className="mt-2 max-w-prose text-muted-foreground">
        Everyone with access to {ctx.organization.name}. Roles decide what each person can see and change.
      </p>

      {canInvite && (
        <section aria-labelledby="invite-heading" className="mt-10 rounded-xl border bg-card p-6">
          <h2 id="invite-heading" className="text-lg font-semibold">Invite someone</h2>
          <div className="mt-4">
            <InviteForm roles={roleOptions} />
          </div>
        </section>
      )}

      <section aria-labelledby="members-heading" className="mt-10">
        <h2 id="members-heading" className="text-lg font-semibold">
          Members <span className="font-sans text-base font-normal text-muted-foreground">({members.length})</span>
        </h2>
        <ul className="mt-4 divide-y overflow-hidden rounded-xl border bg-card">
          {members.map((m) => {
            const isSelf = m.user.id === ctx.userId;
            const manageable = !isSelf && can(ctx.role, "member:update") && canManageMember(ctx.role, m.role);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate font-medium">
                    {m.user.name}
                    {isSelf && <span className="ml-2 text-sm font-normal text-muted-foreground">(you)</span>}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">{m.user.email}</p>
                </div>
                <p className="w-40 text-sm whitespace-nowrap text-muted-foreground">
                  Joined <time dateTime={m.createdAt.toISOString()}>{formatRelative(m.createdAt)}</time>
                </p>
                <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-start">
                {manageable ? (
                  <RoleSelect membershipId={m.id} memberName={m.user.name} role={m.role} options={roleOptions} />
                ) : (
                  <p className="w-36 text-sm">{ROLE_LABELS[m.role]}</p>
                )}
                <div className="sm:w-36 sm:text-right">
                  {(isSelf || manageable) && (
                    <RemoveMemberButton
                      membershipId={m.id}
                      memberName={m.user.name}
                      isSelf={isSelf}
                      workspaceName={ctx.organization.name}
                    />
                  )}
                </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {canInvite && invitations.length > 0 && (
        <section aria-labelledby="pending-heading" className="mt-10">
          <h2 id="pending-heading" className="text-lg font-semibold">Pending invitations</h2>
          <ul className="mt-4 divide-y overflow-hidden rounded-xl border bg-card">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate font-medium">{inv.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {ROLE_LABELS[inv.role]}, invited by {inv.invitedBy?.name ?? "a former member"}
                  </p>
                </div>
                <p className="text-sm text-muted-foreground">
                  Expires <time dateTime={inv.expiresAt.toISOString()}>{formatRelative(inv.expiresAt)}</time>
                </p>
                <RevokeInviteButton invitationId={inv.id} email={inv.email} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
