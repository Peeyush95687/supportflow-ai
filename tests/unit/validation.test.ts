import { describe, expect, it } from "vitest";
import { emailSchema, signupSchema } from "@/lib/validation/auth";
import { createInvitationSchema, updateOrganizationSchema } from "@/lib/validation/organization";

describe("auth validation", () => {
  it("normalises email before validating", () => {
    expect(emailSchema.parse("  Priya@Acme.TEST ")).toBe("priya@acme.test");
  });

  it("enforces the password policy on signup", () => {
    const base = { name: "Priya", email: "p@acme.test" };
    expect(signupSchema.safeParse({ ...base, password: "short1" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, password: "lettersonly" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, password: "12345678" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, password: "longenough1" }).success).toBe(true);
  });
});

describe("organization validation", () => {
  it("rejects unknown roles in invitations", () => {
    expect(createInvitationSchema.safeParse({ email: "a@b.test", role: "SUPERADMIN" }).success).toBe(false);
  });

  it("only accepts 6-digit hex brand colors", () => {
    expect(updateOrganizationSchema.safeParse({ brandColor: "#0B6B6B" }).success).toBe(true);
    expect(updateOrganizationSchema.safeParse({ brandColor: "red" }).success).toBe(false);
    expect(updateOrganizationSchema.safeParse({ brandColor: "#fff" }).success).toBe(false);
  });

  it("strips fields that are not settings (no mass assignment)", () => {
    const parsed = updateOrganizationSchema.parse({ name: "Acme", slug: "hijack", ticketCounter: 0 });
    expect(parsed).toEqual({ name: "Acme" });
  });
});
