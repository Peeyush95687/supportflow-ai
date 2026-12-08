import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "@/lib/redirect";

describe("safeRedirectPath()", () => {
  it("keeps same-site paths", () => {
    expect(safeRedirectPath("/team")).toBe("/team");
    expect(safeRedirectPath("/invite/abc?x=1")).toBe("/invite/abc?x=1");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "team",
    "",
  ])("rejects %j (open redirect)", (value) => {
    expect(safeRedirectPath(value)).toBe("/dashboard");
  });

  it("falls back for non-strings", () => {
    expect(safeRedirectPath(null, "/onboarding")).toBe("/onboarding");
    expect(safeRedirectPath(undefined)).toBe("/dashboard");
  });
});
