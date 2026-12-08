"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { signOut } from "@/lib/auth";
import { getSessionUser } from "@/lib/auth/session";
import { UnauthorizedError } from "@/lib/errors";
import { toFormState, type FormState } from "@/lib/form-state";
import { SESSION_EXPIRED_PATH, homePathFor, requireTenant, setActiveOrganizationCookie } from "@/lib/tenant/context";
import {
  acceptInvitationSchema,
  createInvitationSchema,
  createOrganizationSchema,
  idParam,
  setActiveOrganizationSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
} from "@/lib/validation/organization";
import { acceptInvitation, createInvitation, revokeInvitation } from "@/services/invitation.service";
import { changeMemberRole, removeMember } from "@/services/membership.service";
import { assertMembership, createOrganization, updateOrganization } from "@/services/organization.service";

/*
 * Server actions are public HTTP endpoints. Each one authenticates, resolves
 * the tenant on the server and validates its input, exactly like the API
 * routes, and calls the same services.
 */

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function createWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: String(formData.get("name") ?? "") };
  let organizationId: string;
  try {
    const user = await getSessionUser();
    if (!user) throw new UnauthorizedError();
    const input = createOrganizationSchema.parse(values);
    organizationId = (await createOrganization(user.id, input)).id;
  } catch (error) {
    return toFormState(error, values);
  }
  await setActiveOrganizationCookie(organizationId);
  redirect("/dashboard");
}

export async function switchWorkspaceAction(organizationId: string) {
  const user = await getSessionUser();
  if (!user) redirect(SESSION_EXPIRED_PATH);
  const parsed = setActiveOrganizationSchema.parse({ organizationId });
  const { role } = await assertMembership(user.id, parsed.organizationId);
  await setActiveOrganizationCookie(parsed.organizationId);
  redirect(homePathFor(role));
}

export async function acceptInviteAction(token: string): Promise<FormState> {
  let role: Role;
  try {
    const user = await getSessionUser();
    if (!user) throw new UnauthorizedError();
    const parsed = acceptInvitationSchema.parse({ token });
    const result = await acceptInvitation(user, parsed.token);
    await setActiveOrganizationCookie(result.organizationId);
    role = result.role;
  } catch (error) {
    return toFormState(error);
  }
  redirect(homePathFor(role));
}

export type InviteState = FormState & { inviteUrl?: string };

export async function inviteMemberAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const values = { email: String(formData.get("email") ?? ""), role: String(formData.get("role") ?? "") };
  try {
    const ctx = await requireTenant("member:invite");
    const input = createInvitationSchema.parse(values);
    const { inviteUrl, invitation } = await createInvitation(ctx, input.email, input.role);
    revalidatePath("/team");
    return { ok: true, message: `Invitation created for ${invitation.email}.`, inviteUrl };
  } catch (error) {
    return toFormState(error, values);
  }
}

export async function changeRoleAction(membershipId: string, role: string): Promise<FormState> {
  try {
    const ctx = await requireTenant();
    const input = updateMemberRoleSchema.parse({ role });
    await changeMemberRole(ctx, idParam.parse(membershipId), input.role);
    revalidatePath("/team");
    return { ok: true, message: "Role updated." };
  } catch (error) {
    return toFormState(error);
  }
}

export async function removeMemberAction(membershipId: string): Promise<FormState> {
  let left = false;
  try {
    const ctx = await requireTenant();
    left = (await removeMember(ctx, idParam.parse(membershipId))).left;
  } catch (error) {
    return toFormState(error);
  }
  if (left) redirect("/");
  revalidatePath("/team");
  return { ok: true, message: "Member removed." };
}

export async function revokeInviteAction(invitationId: string): Promise<FormState> {
  try {
    const ctx = await requireTenant("member:invite");
    await revokeInvitation(ctx, idParam.parse(invitationId));
    revalidatePath("/team");
    return { ok: true, message: "Invitation revoked." };
  } catch (error) {
    return toFormState(error);
  }
}

export async function updateWorkspaceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    name: String(formData.get("name") ?? ""),
    supportEmail: String(formData.get("supportEmail") ?? ""),
    brandColor: String(formData.get("brandColor") ?? ""),
  };
  try {
    const ctx = await requireTenant("org:update");
    const input = updateOrganizationSchema.parse({
      name: values.name,
      supportEmail: values.supportEmail || null,
      brandColor: values.brandColor || null,
      aiEnabled: formData.get("aiEnabled") === "on",
    });
    await updateOrganization(ctx, input);
    revalidatePath("/", "layout");
    return { ok: true, message: "Workspace settings saved.", values };
  } catch (error) {
    return toFormState(error, values);
  }
}
