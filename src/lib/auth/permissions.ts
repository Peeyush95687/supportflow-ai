import type { Role } from "@/generated/prisma/enums";

/**
 * Role-based access control. Pure functions with no I/O, so every rule is
 * unit-tested directly. The backend calls these; the UI only uses them to hide
 * controls a user couldn't use anyway.
 */
export const PERMISSIONS = {
  "org:update": ["OWNER", "ADMIN"],
  "org:delete": ["OWNER"],
  "member:read": ["OWNER", "ADMIN", "AGENT"],
  "member:invite": ["OWNER", "ADMIN"],
  "member:update": ["OWNER", "ADMIN"],
  "member:remove": ["OWNER", "ADMIN"],
  "ticket:read_all": ["OWNER", "ADMIN", "AGENT"],
  "ticket:read_own": ["CUSTOMER"],
  "ticket:create": ["OWNER", "ADMIN", "AGENT", "CUSTOMER"],
  "ticket:reply": ["OWNER", "ADMIN", "AGENT", "CUSTOMER"],
  "ticket:update": ["OWNER", "ADMIN", "AGENT"],
  "ticket:assign": ["OWNER", "ADMIN", "AGENT"],
  "ticket:archive": ["OWNER", "ADMIN"],
  "ticket:internal_note": ["OWNER", "ADMIN", "AGENT"],
  "knowledge:read": ["OWNER", "ADMIN", "AGENT"],
  "knowledge:manage": ["OWNER", "ADMIN"],
  "analytics:read": ["OWNER", "ADMIN", "AGENT"],
  "audit:read": ["OWNER", "ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export const STAFF_ROLES: readonly Role[] = ["OWNER", "ADMIN", "AGENT"];
export const isStaff = (role: Role) => STAFF_ROLES.includes(role);

/**
 * Which roles an actor may hand out (via invite or role change).
 * OWNER: any role. ADMIN: AGENT or CUSTOMER, so an admin cannot create peers or
 * owners and escalate their own team's power. Everyone else: none.
 */
export function assignableRoles(actor: Role): Role[] {
  switch (actor) {
    case "OWNER":
      return ["OWNER", "ADMIN", "AGENT", "CUSTOMER"];
    case "ADMIN":
      return ["AGENT", "CUSTOMER"];
    default:
      return [];
  }
}

/**
 * Whether `actor` may change or remove a member currently holding `target`.
 * OWNER can manage anyone; ADMIN only AGENT and CUSTOMER members.
 * Self-management and the last-owner rule are enforced in the service, where
 * the identities and counts are known.
 */
export function canManageMember(actor: Role, target: Role): boolean {
  return assignableRoles(actor).includes(target);
}

export function canChangeRole(actor: Role, from: Role, to: Role): boolean {
  return canManageMember(actor, from) && assignableRoles(actor).includes(to);
}

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  AGENT: "Agent",
  CUSTOMER: "Customer",
};
