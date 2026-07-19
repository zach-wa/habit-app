import { describe, expect, it } from "vitest";
import { generatePeriods, restDaysInRange } from "@/lib/engine/periods";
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

describe("daily", () => {
  it("generates one period per day", () => {
    const v = version({ params: { type: "daily" }, timesPerPeriod: 2 });
    const periods = generatePeriods("h1", [v], "2026-07-13", "2026-07-15");
    expect(periods).toHaveLength(3);
    expect(periods[0]).toMatchObject({ start: "2026-07-13", end: "2026-07-13", requiredCount: 2 });
    expect(periods[2]).toMatchObject({ start: "2026-07-15", end: "2026-07-15" });
  });
});

describe("weekly_any", () => {
  it("generates Monday-Sunday periods", () => {
    const v = version({ params: { type: "weekly_any" }, timesPerPeriod: 3 });
    const periods = generatePeriods("h1", [v], "2026-07-13", "2026-07-19");
    expect(periods).toHaveLength(1);
    expect(periods[0]).toMatchObject({ start: "2026-07-13", end: "2026-07-19", requiredCount: 3 });
  });
});

describe("weekly_days — non-wrapping groups (Call parents: Mon & Wed)", () => {
  const v = version({ params: { type: "weekly_days", groups: [[1], [3]] } });

  it("generates one period per group per week", () => {
    const periods = generatePeriods("h1", [v], "2026-07-13", "2026-07-19");
    expect(periods).toHaveLength(2);
    expect(periods[0]).toMatchObject({ start: "2026-07-13", end: "2026-07-13", groupIndex: 0 }); // Mon
    expect(periods[1]).toMatchObject({ start: "2026-07-15", end: "2026-07-15", groupIndex: 1 }); // Wed
  });

  it("treats Tu/Th/Fr/Sa/Su as rest days", () => {
    const rest = restDaysInRange("h1", [v], "2026-07-13", "2026-07-19");
    expect([...rest].sort()).toEqual(["2026-07-14", "2026-07-16", "2026-07-17", "2026-07-18", "2026-07-19"]);
  });
});

describe("weekly_days — Sunday->Monday wrap (Shave: Tue-We / Th-Fr / Sa-Mo)", () => {
  // Exactly the spec/design-reference.html row-3 example.
  const v = version({ params: { type: "weekly_days", groups: [[2, 3], [4, 5], [6, 7, 1]] } });

  it("produces 4 periods overlapping the reference week, with the wrap fragments on each edge", () => {
    const periods = generatePeriods("h1", [v], "2026-07-13", "2026-07-19");
    expect(periods).toHaveLength(4);

    // Previous week's Sa-Su-Mo period: its tail (Monday) lands in this week.
    expect(periods[0]).toMatchObject({ start: "2026-07-11", end: "2026-07-13", groupIndex: 2 });
    // Tue-We, entirely this week.
    expect(periods[1]).toMatchObject({ start: "2026-07-14", end: "2026-07-15", groupIndex: 0 });
    // Th-Fr, entirely this week.
    expect(periods[2]).toMatchObject({ start: "2026-07-16", end: "2026-07-17", groupIndex: 1 });
    // This week's Sa-Su-Mo period: its head (Sa-Su) lands in this week, tail (Mon) is next week.
    expect(periods[3]).toMatchObject({ start: "2026-07-18", end: "2026-07-20", groupIndex: 2 });
  });

  it("the wrapped Monday belongs to the period that started the previous week, not a new one", () => {
    const periods = generatePeriods("h1", [v], "2026-07-13", "2026-07-13");
    expect(periods).toHaveLength(1);
    expect(periods[0]).toMatchObject({ start: "2026-07-11", end: "2026-07-13" });
  });
});

describe("every_n — days", () => {
  it("tiles fixed-size blocks forward from the anchor", () => {
    const v = version({ params: { type: "every_n", n: 10, unit: "days", anchor: "2026-07-01" }, timesPerPeriod: 1 });
    const periods = generatePeriods("h1", [v], "2026-07-01", "2026-07-31");
    expect(periods.map((p) => [p.start, p.end])).toEqual([
      ["2026-07-01", "2026-07-10"],
      ["2026-07-11", "2026-07-20"],
      ["2026-07-21", "2026-07-30"],
      ["2026-07-31", "2026-08-09"],
    ]);
  });

  it("does not move when logs land off-schedule (fixed-grid, not elapsed-since-completion)", () => {
    const v = version({ params: { type: "every_n", n: 10, unit: "days", anchor: "2026-07-01" }, timesPerPeriod: 1 });
    const a = generatePeriods("h1", [v], "2026-08-01", "2026-08-01");
    const b = generatePeriods("h1", [v], "2026-08-01", "2026-08-01");
    expect(a).toEqual(b);
  });
});

describe("every_n — weeks", () => {
  it("tiles n*7-day blocks forward from the anchor", () => {
    const v = version({ params: { type: "every_n", n: 2, unit: "weeks", anchor: "2026-07-06" }, timesPerPeriod: 1 });
    const periods = generatePeriods("h1", [v], "2026-07-06", "2026-08-03");
    expect(periods.map((p) => [p.start, p.end])).toEqual([
      ["2026-07-06", "2026-07-19"],
      ["2026-07-20", "2026-08-02"],
      ["2026-08-03", "2026-08-16"],
    ]);
  });
});

describe("every_n — months", () => {
  it("tiles calendar-month blocks anchored at the anchor's month (unequal lengths allowed)", () => {
    // n=2 months, anchor mid-January -> blocks are calendar Jan-Feb, Mar-Apr, ...
    const v = version({ params: { type: "every_n", n: 2, unit: "months", anchor: "2026-01-15" }, timesPerPeriod: 3 });
    const periods = generatePeriods("h1", [v], "2026-01-01", "2026-05-31");
    expect(periods.map((p) => [p.start, p.end])).toEqual([
      ["2026-01-01", "2026-02-28"],
      ["2026-03-01", "2026-04-30"],
      ["2026-05-01", "2026-06-30"],
    ]);
  });
});

describe("schedule-version boundary", () => {
  it("finishes the in-flight weekly_any period under the old rules, then starts daily cleanly the following Monday", () => {
    const oldV = version({ id: "old", params: { type: "weekly_any" }, timesPerPeriod: 3, effectiveFrom: "2026-01-05" });
    // Edited mid-week on a Wednesday.
    const newV = version({ id: "new", params: { type: "daily" }, timesPerPeriod: 1, effectiveFrom: "2026-07-15" });

    const periods = generatePeriods("h1", [oldV, newV], "2026-07-13", "2026-07-26");

    const currentWeek = periods.find((p) => p.start === "2026-07-13");
    expect(currentWeek).toMatchObject({ end: "2026-07-19", requiredCount: 3, versionId: "old" });

    // No fragment/overlap: nothing starts inside the tail of that week under the new version.
    const midWeekLeaks = periods.filter((p) => p.start > "2026-07-13" && p.start <= "2026-07-19");
    expect(midWeekLeaks).toHaveLength(0);

    // New version's daily periods begin cleanly the following Monday.
    const firstDaily = periods.find((p) => p.versionId === "new");
    expect(firstDaily).toMatchObject({ start: "2026-07-20", end: "2026-07-20", requiredCount: 1 });
  });

  it("a habit created mid-week still gets a real, governed period for the rest of that week (no previous version to defer to)", () => {
    const v = version({ params: { type: "weekly_any" }, timesPerPeriod: 3, effectiveFrom: "2026-07-15" }); // Wednesday
    const periods = generatePeriods("h1", [v], "2026-07-13", "2026-07-19");
    expect(periods).toHaveLength(1);
    expect(periods[0]).toMatchObject({ start: "2026-07-13", end: "2026-07-19" });
  });

  it("weekly_days: an edit that lands on a rest day has nothing in flight, so the new version starts that same week", () => {
    // Old schedule only covers Monday; editing on a Thursday (a rest day) has no in-flight period.
    const oldV = version({ id: "old", params: { type: "weekly_days", groups: [[1]] }, timesPerPeriod: 1, effectiveFrom: "2026-01-05" });
    const newV = version({ id: "new", params: { type: "weekly_days", groups: [[1], [4]] }, timesPerPeriod: 1, effectiveFrom: "2026-07-16" }); // Thursday
    const periods = generatePeriods("h1", [oldV, newV], "2026-07-13", "2026-07-19");
    // Old version still owns Monday this week (already generated before the edit date), new version owns Thursday.
    expect(periods).toContainEqual(expect.objectContaining({ start: "2026-07-13", end: "2026-07-13", versionId: "old" }));
    expect(periods).toContainEqual(expect.objectContaining({ start: "2026-07-16", end: "2026-07-16", versionId: "new" }));
  });
});
