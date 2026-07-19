import { describe, expect, it } from "vitest";
import { rollingRate, totalCompleted } from "@/lib/engine/stats";
import type { PeriodWithStatus, PeriodStatus } from "@/lib/engine/status";

function period(start: string, end: string, requiredCount: number, cappedSum: number, status: PeriodStatus): PeriodWithStatus {
  return { habitId: "h1", versionId: "v1", start, end, requiredCount, groupIndex: null, status, loggedSum: cappedSum, cappedSum };
}

describe("rollingRate", () => {
  it("pro-rates a period straddling the window's lower edge by its days inside the window", () => {
    const today = "2026-07-22";
    // Window is [2026-06-23, 2026-07-22] (30 days).
    const periods = [
      // Straddles the lower edge: 7-day period, only 4 days (06-23..06-26) are inside the window.
      period("2026-06-20", "2026-06-26", 7, 7, "complete"),
      // Fully inside the window.
      period("2026-07-01", "2026-07-07", 7, 7, "complete"),
      // Fully inside the window, partial completion.
      period("2026-07-08", "2026-07-14", 7, 3, "partial"),
      // Fully inside the window but skipped — must be excluded entirely.
      period("2026-07-15", "2026-07-21", 7, 0, "skipped"),
    ];

    const rate = rollingRate(periods, today, 30);

    // straddling: 7 * (4/7) = 4 both sides -> contributes 4/4
    // full complete: 7/7
    // partial: 3/7
    // skipped: excluded
    // numerator = 4 + 7 + 3 = 14, denominator = 4 + 7 + 7 = 18
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo(14 / 18, 10);
  });

  it("returns null when there is nothing to score in the window (no misleading 0%)", () => {
    expect(rollingRate([], "2026-07-22", 30)).toBeNull();
  });

  it("a fully-skipped window contributes nothing and also returns null", () => {
    const periods = [period("2026-07-15", "2026-07-21", 7, 0, "skipped")];
    expect(rollingRate(periods, "2026-07-22", 30)).toBeNull();
  });

  it("an open (in-progress) period is included using its partial progress so far", () => {
    const today = "2026-07-16";
    const periods = [period("2026-07-13", "2026-07-19", 7, 2, "open")];
    const rate = rollingRate(periods, today, 30);
    expect(rate!).toBeCloseTo(2 / 7, 10);
  });

  it("full completion never exceeds 100% even if raw logs would (cap already applied upstream)", () => {
    const periods = [period("2026-07-01", "2026-07-07", 3, 3, "complete")];
    const rate = rollingRate(periods, "2026-07-10", 30);
    expect(rate!).toBeLessThanOrEqual(1);
    expect(rate!).toBeCloseTo(1, 10);
  });
});

describe("totalCompleted", () => {
  it("counts only complete periods, not raw logs", () => {
    const periods = [
      period("2026-07-01", "2026-07-01", 1, 1, "complete"),
      period("2026-07-02", "2026-07-02", 1, 0, "missed"),
      period("2026-07-03", "2026-07-03", 1, 1, "complete"),
      period("2026-07-04", "2026-07-04", 1, 0, "skipped"),
      period("2026-07-05", "2026-07-05", 1, 1, "open"),
    ];
    expect(totalCompleted(periods)).toBe(2);
  });
});
