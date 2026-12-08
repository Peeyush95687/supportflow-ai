import { describe, expect, it } from "vitest";
import { afterCustomerReply, afterStaffReply, isActive, lifecycleTimestamps } from "@/lib/tickets/workflow";

describe("afterCustomerReply", () => {
  it("reopens tickets that were waiting on the customer or resolved", () => {
    expect(afterCustomerReply("WAITING")).toEqual({ allowed: true, nextStatus: "OPEN" });
    expect(afterCustomerReply("RESOLVED")).toEqual({ allowed: true, nextStatus: "OPEN" });
  });
  it("leaves open and in-progress tickets alone", () => {
    expect(afterCustomerReply("OPEN")).toEqual({ allowed: true, nextStatus: "OPEN" });
    expect(afterCustomerReply("IN_PROGRESS")).toEqual({ allowed: true, nextStatus: "IN_PROGRESS" });
  });
  it("refuses replies on closed tickets", () => {
    expect(afterCustomerReply("CLOSED").allowed).toBe(false);
  });
});

describe("afterStaffReply", () => {
  it("moves an open ticket to in progress", () => {
    expect(afterStaffReply("OPEN")).toEqual({ allowed: true, nextStatus: "IN_PROGRESS" });
  });
  it("keeps other statuses", () => {
    for (const s of ["IN_PROGRESS", "WAITING", "RESOLVED"] as const) {
      expect(afterStaffReply(s)).toEqual({ allowed: true, nextStatus: s });
    }
  });
  it("refuses replies on closed tickets", () => {
    expect(afterStaffReply("CLOSED").allowed).toBe(false);
  });
});

describe("lifecycleTimestamps", () => {
  const now = new Date("2026-12-07T10:00:00Z");
  const earlier = new Date("2026-12-01T10:00:00Z");
  const none = { resolvedAt: null, closedAt: null };

  it("stamps resolvedAt on resolve and keeps the first stamp", () => {
    expect(lifecycleTimestamps("RESOLVED", none, now)).toEqual({ resolvedAt: now, closedAt: null });
    expect(lifecycleTimestamps("RESOLVED", { resolvedAt: earlier, closedAt: null }, now).resolvedAt).toBe(earlier);
  });
  it("closing also counts as resolved", () => {
    expect(lifecycleTimestamps("CLOSED", none, now)).toEqual({ resolvedAt: now, closedAt: now });
  });
  it("clears both when a ticket is reopened", () => {
    expect(lifecycleTimestamps("OPEN", { resolvedAt: earlier, closedAt: earlier }, now)).toEqual(none);
  });
});

it("isActive covers open, in progress and waiting", () => {
  expect(["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"].filter((s) => isActive(s as never))).toEqual([
    "OPEN",
    "IN_PROGRESS",
    "WAITING",
  ]);
});
