import { describe, expect, it } from "vitest";
import {
  assignableRoles,
  can,
  canChangeRole,
  canManageMember,
  isStaff,
  PERMISSIONS,
} from "@/lib/auth/permissions";
import type { Role } from "@/generated/prisma/enums";

const ROLES: Role[] = ["OWNER", "ADMIN", "AGENT", "CUSTOMER"];

describe("can()", () => {
  it("never grants a customer staff-level access", () => {
    const staffOnly = [
      "member:read", "member:invite", "ticket:read_all", "ticket:update",
      "ticket:assign", "ticket:internal_note", "knowledge:read", "analytics:read",
    ] as const;
    for (const permission of staffOnly) expect(can("CUSTOMER", permission)).toBe(false);
  });

  it("limits workspace deletion to owners", () => {
    expect(ROLES.filter((r) => can(r, "org:delete"))).toEqual(["OWNER"]);
  });

  it("lets agents work tickets but not manage the team or knowledge base", () => {
    expect(can("AGENT", "ticket:assign")).toBe(true);
    expect(can("AGENT", "member:invite")).toBe(false);
    expect(can("AGENT", "member:remove")).toBe(false);
    expect(can("AGENT", "knowledge:manage")).toBe(false);
    expect(can("AGENT", "org:update")).toBe(false);
  });

  it("gives every permission to at least one role", () => {
    for (const roles of Object.values(PERMISSIONS)) expect(roles.length).toBeGreaterThan(0);
  });
});

describe("role hierarchy", () => {
  it("lets owners assign any role", () => {
    expect(assignableRoles("OWNER")).toEqual(ROLES);
  });

  it("stops admins from creating admins or owners (no privilege escalation)", () => {
    expect(assignableRoles("ADMIN")).toEqual(["AGENT", "CUSTOMER"]);
    expect(canChangeRole("ADMIN", "AGENT", "ADMIN")).toBe(false);
    expect(canChangeRole("ADMIN", "AGENT", "OWNER")).toBe(false);
    expect(canChangeRole("ADMIN", "CUSTOMER", "AGENT")).toBe(true);
  });

  it("stops admins from touching owners or other admins", () => {
    expect(canManageMember("ADMIN", "OWNER")).toBe(false);
    expect(canManageMember("ADMIN", "ADMIN")).toBe(false);
    expect(canChangeRole("ADMIN", "OWNER", "CUSTOMER")).toBe(false);
  });

  it("gives agents and customers no management rights", () => {
    for (const actor of ["AGENT", "CUSTOMER"] as const) {
      expect(assignableRoles(actor)).toEqual([]);
      for (const target of ROLES) expect(canManageMember(actor, target)).toBe(false);
    }
  });

  it("classifies staff roles", () => {
    expect(ROLES.filter(isStaff)).toEqual(["OWNER", "ADMIN", "AGENT"]);
  });
});
