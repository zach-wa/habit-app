import { describe, expect, it } from "vitest";
import { directlyEditablePeriodStarts } from "@/lib/interaction/editability";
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

describe("directlyEditablePeriodStarts — daily", () => {
  it("today and yesterday are editable; the day before that is not", () => {
    const v = version({ params: { type: "daily" } });
    const editable = directlyEditablePeriodStarts("h1", [v], [], "2026-07-16");
    expect(editable.has("2026-07-16")).toBe(true); // today (open)
    expect(editable.has("2026-07-15")).toBe(true); // yesterday
    expect(editable.has("2026-07-14")).toBe(false);
  });
});

describe("directlyEditablePeriodStarts — weekly_any", () => {
  it("the current (open) week and the immediately previous week are editable", () => {
    const v = version({ params: { type: "weekly_any" } });
    // Today is Thursday 2026-07-16 -> open week starts Mon 2026-07-13.
    const editable = directlyEditablePeriodStarts("h1", [v], [], "2026-07-16");
    expect(editable.has("2026-07-13")).toBe(true); // this week
    expect(editable.has("2026-07-06")).toBe(true); // previous week
    expect(editable.has("2026-06-29")).toBe(false); // two weeks back
  });
});

describe("directlyEditablePeriodStarts — weekly_days with interleaved groups", () => {
  it("'immediately previous' means the previous period in the full chronological sequence, which may belong to a different group", () => {
    // Groups: Mon-only, Wed-only. Today is Thursday, so the open period is
    // undefined for THIS schedule on a Thursday (no group covers Thursday)
    // — use a today that falls inside a group instead: Wednesday.
    const v = version({ params: { type: "weekly_days", groups: [[1], [3]] } });
    const editable = directlyEditablePeriodStarts("h1", [v], [], "2026-07-15"); // Wednesday, open
    expect(editable.has("2026-07-15")).toBe(true); // open (Wed)
    expect(editable.has("2026-07-13")).toBe(true); // immediately previous chronological period (Mon), a different group
  });
});

describe("directlyEditablePeriodStarts — no open period", () => {
  it("returns an empty set rather than throwing when nothing is open (e.g. no schedule yet)", () => {
    const editable = directlyEditablePeriodStarts("h1", [], [], "2026-07-16");
    expect(editable.size).toBe(0);
  });
});
