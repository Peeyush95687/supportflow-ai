import { describe, expect, it } from "vitest";
import { parseRange } from "@/lib/analytics/range";
import { formatDuration } from "@/lib/format";

describe("parseRange()", () => {
  it("accepts the offered ranges", () => {
    expect(parseRange("7")).toBe(7);
    expect(parseRange("30")).toBe(30);
    expect(parseRange(["90", "7"])).toBe(90);
  });

  it("falls back to 30 days for anything else", () => {
    for (const bad of [undefined, null, "", "14", "-7", "7.5", "abc", "1e9", ["bogus"]]) {
      expect(parseRange(bad)).toBe(30);
    }
  });
});

describe("formatDuration()", () => {
  it("picks a readable unit", () => {
    expect(formatDuration(0.2)).toBe("1 s");
    expect(formatDuration(17.4)).toBe("17 s");
    expect(formatDuration(60)).toBe("1 min");
    expect(formatDuration(3_599)).toBe("60 min");
    expect(formatDuration(3_600)).toBe("1 h");
    expect(formatDuration(5_400)).toBe("1.5 h");
    expect(formatDuration(86_400)).toBe("1 day");
    expect(formatDuration(190_080)).toBe("2.2 days");
  });
});
