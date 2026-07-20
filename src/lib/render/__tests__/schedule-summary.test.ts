import { describe, expect, it } from "vitest";
import { formatScheduleSummary } from "@/lib/render/schedule-summary";
import type { ScheduleVersion } from "@/lib/types";

function version(overrides: Partial<ScheduleVersion> & Pick<ScheduleVersion, "params">): ScheduleVersion {
  return {
    id: "v1",
    habitId: "h1",
    effectiveFrom: "2026-01-01",
    type: overrides.params.type,
    timesPerPeriod: 1,
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("formatScheduleSummary", () => {
  it("daily", () => {
    expect(formatScheduleSummary(version({ params: { type: "daily" }, timesPerPeriod: 2 }))).toBe("2× per day");
  });

  it("weekly_any", () => {
    expect(formatScheduleSummary(version({ params: { type: "weekly_any" }, timesPerPeriod: 3 }))).toBe("3× per week / any days");
  });

  it("weekly_days — single-day groups", () => {
    expect(formatScheduleSummary(version({ params: { type: "weekly_days", groups: [[1], [3]] } }))).toBe("Mo / We");
  });

  it("weekly_days — multi-day and wrapping groups", () => {
    const v = version({ params: { type: "weekly_days", groups: [[2, 3], [4, 5], [6, 7, 1]] } });
    expect(formatScheduleSummary(v)).toBe("Tu–We / Th–Fr / Sa–Mo");
  });

  it("every_n — days/weeks, single occurrence", () => {
    expect(formatScheduleSummary(version({ params: { type: "every_n", n: 15, unit: "days", anchor: "2026-01-01" } }))).toBe("Every 15 days");
  });

  it("every_n — with times per period", () => {
    const v = version({ params: { type: "every_n", n: 2, unit: "months", anchor: "2026-01-01" }, timesPerPeriod: 3 });
    expect(formatScheduleSummary(v)).toBe("Every 2 months, 3× per period");
  });
});
