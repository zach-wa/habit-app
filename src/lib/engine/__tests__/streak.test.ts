import { describe, expect, it } from "vitest";
import { computeStreak } from "@/lib/engine/streak";
import type { PeriodWithStatus, PeriodStatus } from "@/lib/engine/status";

function periods(statuses: PeriodStatus[]): PeriodWithStatus[] {
  return statuses.map((status, i) => ({
    habitId: "h1",
    versionId: "v1",
    start: `2026-07-${String(i + 1).padStart(2, "0")}`,
    end: `2026-07-${String(i + 1).padStart(2, "0")}`,
    requiredCount: 1,
    groupIndex: null,
    status,
    loggedSum: status === "complete" ? 1 : 0,
    cappedSum: status === "complete" ? 1 : 0,
  }));
}

describe("computeStreak", () => {
  it("counts consecutive completes", () => {
    const { current, best } = computeStreak(periods(["complete", "complete", "complete"]));
    expect(current).toBe(3);
    expect(best).toBe(3);
  });

  it("a skip freezes the streak — it neither breaks nor extends it", () => {
    // 3 complete, then a skip, then 1 more complete: skip is transparent,
    // so this should read as a continuous run of 4, not reset to 1.
    const result = computeStreak(periods(["complete", "complete", "complete", "skipped", "complete"]));
    expect(result.current).toBe(4);
  });

  it("multiple consecutive skips are all frozen through", () => {
    const result = computeStreak(periods(["complete", "complete", "skipped", "skipped", "skipped", "complete"]));
    expect(result.current).toBe(3);
  });

  it("a missed or partial period resets the running streak to 0", () => {
    const missed = computeStreak(periods(["complete", "complete", "missed", "complete"]));
    expect(missed.current).toBe(1);

    const partial = computeStreak(periods(["complete", "complete", "partial", "complete"]));
    expect(partial.current).toBe(1);
  });

  it("the trailing open period is neutral: current streak reflects only the last closed period", () => {
    const withOpen = computeStreak(periods(["complete", "complete", "complete", "open"]));
    const withoutOpen = computeStreak(periods(["complete", "complete", "complete"]));
    expect(withOpen.current).toBe(withoutOpen.current);
    expect(withOpen.current).toBe(3);
  });

  it("best streak is the historical max, even if the current streak is lower", () => {
    const result = computeStreak(periods(["complete", "complete", "complete", "complete", "complete", "missed", "complete"]));
    expect(result.best).toBe(5);
    expect(result.current).toBe(1);
  });

  it("future periods are ignored entirely", () => {
    const result = computeStreak(periods(["complete", "complete", "open", "future", "future"]));
    expect(result.current).toBe(2);
  });

  it("an all-skipped history has a streak of 0, not undefined behavior", () => {
    const result = computeStreak(periods(["skipped", "skipped", "skipped"]));
    expect(result.current).toBe(0);
    expect(result.best).toBe(0);
  });
});
