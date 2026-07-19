import { describe, expect, it } from "vitest";
import { nextCount } from "@/lib/interaction/cycle";

describe("nextCount", () => {
  it("cycles 0 -> 1 -> ... -> required -> 0", () => {
    expect(nextCount(0, 3)).toBe(1);
    expect(nextCount(1, 3)).toBe(2);
    expect(nextCount(2, 3)).toBe(3);
    expect(nextCount(3, 3)).toBe(0);
  });

  it("is a simple toggle for a count-1 slot", () => {
    expect(nextCount(0, 1)).toBe(1);
    expect(nextCount(1, 1)).toBe(0);
  });

  it("never exceeds required, even if current somehow already does", () => {
    expect(nextCount(5, 3)).toBe(0);
  });

  it("degrades to 0 for a non-positive requirement", () => {
    expect(nextCount(0, 0)).toBe(0);
    expect(nextCount(1, 0)).toBe(0);
  });
});
