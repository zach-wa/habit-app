import { describe, expect, it } from "vitest";
import { buildWeekSegments } from "@/lib/render/week-segments";
import type { HabitLog, ScheduleVersion } from "@/lib/types";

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

function log(overrides: Partial<HabitLog>): HabitLog {
  return { id: "l", habitId: "h1", date: "2026-07-01", count: 1, isSkip: false, updatedAt: "2026-07-01T00:00:00Z", ...overrides };
}

describe("buildWeekSegments — Shave (Tue-We / Th-Fr / Sa-Mo wrap)", () => {
  const v = version({ params: { type: "weekly_days", groups: [[2, 3], [4, 5], [6, 7, 1]] } });

  it("matches the design reference's 4-segment row exactly (fade-l pill, solid pill, open pill, fade-r pill)", () => {
    const logs = [log({ date: "2026-07-11", count: 1 }), log({ date: "2026-07-14", count: 1 })];
    const segments = buildWeekSegments("h1", [v], "2026-07-13", logs, "2026-07-16");

    expect(segments).toHaveLength(4);

    expect(segments[0]).toMatchObject({ kind: "pill", startCol: 0, span: 1, fadeL: true, fadeR: false, status: "complete" });
    expect(segments[1]).toMatchObject({ kind: "pill", startCol: 1, span: 2, fadeL: false, fadeR: false, status: "complete" });
    expect(segments[2]).toMatchObject({ kind: "pill", startCol: 3, span: 2, fadeL: false, fadeR: false, status: "open" });
    expect(segments[3]).toMatchObject({ kind: "pill", startCol: 5, span: 2, fadeL: false, fadeR: true, status: "future" });
  });
});

describe("buildWeekSegments — Call parents (Mon & Wed, single-day groups)", () => {
  const v = version({ params: { type: "weekly_days", groups: [[1], [3]] } });

  it("renders single-day groups as cells (not pills), and uncovered days as rest", () => {
    const logs = [log({ date: "2026-07-13", count: 1 })]; // Monday complete
    const segments = buildWeekSegments("h1", [v], "2026-07-13", logs, "2026-07-16");

    expect(segments).toHaveLength(7);
    expect(segments[0]).toMatchObject({ kind: "cell", startCol: 0, status: "complete" }); // Mon
    expect(segments[1]).toMatchObject({ kind: "rest", startCol: 1 }); // Tue
    expect(segments[2]).toMatchObject({ kind: "cell", startCol: 2, status: "missed" }); // Wed, closed & unlogged
    expect(segments[3]).toMatchObject({ kind: "rest", startCol: 3 }); // Thu
  });
});

describe("buildWeekSegments — skip explosion", () => {
  it("a skipped multi-day period renders as N separate rest dots, not one merged shape", () => {
    const v = version({ params: { type: "weekly_any" }, timesPerPeriod: 3 });
    const logs = [log({ date: "2026-07-13", count: 0, isSkip: true })]; // skip logged on period start
    const segments = buildWeekSegments("h1", [v], "2026-07-13", logs, "2026-07-16");

    expect(segments).toHaveLength(7);
    for (const s of segments) {
      expect(s.kind).toBe("rest");
      expect(s.status).toBe("skipped");
    }
  });
});

describe("buildWeekSegments — daily", () => {
  it("every day is its own cell", () => {
    const v = version({ params: { type: "daily" }, timesPerPeriod: 2 });
    const segments = buildWeekSegments("h1", [v], "2026-07-13", [], "2026-07-16");
    expect(segments).toHaveLength(7);
    expect(segments.every((s) => s.kind === "cell")).toBe(true);
  });
});

describe("buildWeekSegments — full-width pill (Gym: weekly_any x3)", () => {
  it("renders one 7-wide open pill with no fades when fully inside the week", () => {
    const v = version({ params: { type: "weekly_any" }, timesPerPeriod: 3 });
    const logs = [log({ date: "2026-07-13", count: 2 })];
    const segments = buildWeekSegments("h1", [v], "2026-07-13", logs, "2026-07-16");
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ kind: "pill", startCol: 0, span: 7, fadeL: false, fadeR: false, status: "open", cappedSum: 2, requiredCount: 3 });
  });
});
