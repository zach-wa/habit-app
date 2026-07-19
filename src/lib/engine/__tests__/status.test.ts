import { describe, expect, it } from "vitest";
import { computeStatus, computeStatuses, logsByDate } from "@/lib/engine/status";
import type { Period } from "@/lib/engine/periods";
import type { HabitLog } from "@/lib/types";

function period(overrides: Partial<Period>): Period {
  return { habitId: "h1", versionId: "v1", start: "2026-07-13", end: "2026-07-13", requiredCount: 1, groupIndex: null, ...overrides };
}

function log(overrides: Partial<HabitLog>): HabitLog {
  return { id: "l1", habitId: "h1", date: "2026-07-13", count: 1, isSkip: false, updatedAt: "2026-07-13T00:00:00Z", ...overrides };
}

describe("computeStatus", () => {
  it("is 'future' when the period starts after today", () => {
    const p = period({ start: "2026-07-20", end: "2026-07-20" });
    const s = computeStatus(p, new Map(), "2026-07-16");
    expect(s.status).toBe("future");
  });

  it("is 'open' when today falls within the period, regardless of logged count", () => {
    const p = period({ start: "2026-07-16", end: "2026-07-17" });
    const s = computeStatus(p, new Map(), "2026-07-16");
    expect(s.status).toBe("open");
  });

  it("is 'complete' when the closed period's capped sum meets the requirement", () => {
    const p = period({ start: "2026-07-10", end: "2026-07-10", requiredCount: 2 });
    const byDate = logsByDate([log({ date: "2026-07-10", count: 2 })]);
    const s = computeStatus(p, byDate, "2026-07-16");
    expect(s.status).toBe("complete");
    expect(s.cappedSum).toBe(2);
  });

  it("is 'partial' when a closed period has some but not enough logged", () => {
    const p = period({ start: "2026-07-10", end: "2026-07-10", requiredCount: 2 });
    const byDate = logsByDate([log({ date: "2026-07-10", count: 1 })]);
    const s = computeStatus(p, byDate, "2026-07-16");
    expect(s.status).toBe("partial");
  });

  it("is 'missed' — a plain empty socket, not a rest dot — when a closed period has zero logged", () => {
    const p = period({ start: "2026-07-10", end: "2026-07-10" });
    const s = computeStatus(p, new Map(), "2026-07-16");
    expect(s.status).toBe("missed");
  });

  it("caps the sum at requiredCount even if raw logged count exceeds it", () => {
    const p = period({ start: "2026-07-10", end: "2026-07-11", requiredCount: 1 });
    const byDate = logsByDate([log({ date: "2026-07-10", count: 1 }), log({ date: "2026-07-11", count: 5 })]);
    const s = computeStatus(p, byDate, "2026-07-16");
    expect(s.loggedSum).toBe(6);
    expect(s.cappedSum).toBe(1);
    expect(s.status).toBe("complete");
  });

  it("is 'skipped' when the period's start date is marked is_skip, overriding any count", () => {
    const p = period({ start: "2026-07-10", end: "2026-07-10", requiredCount: 1 });
    const byDate = logsByDate([log({ date: "2026-07-10", count: 0, isSkip: true })]);
    const s = computeStatus(p, byDate, "2026-07-16");
    expect(s.status).toBe("skipped");
  });

  it("computeStatuses maps a whole period list against the same log set", () => {
    const periods = [period({ start: "2026-07-10", end: "2026-07-10" }), period({ start: "2026-07-11", end: "2026-07-11" })];
    const logs = [log({ date: "2026-07-10", count: 1 })];
    const results = computeStatuses(periods, logs, "2026-07-16");
    expect(results.map((r) => r.status)).toEqual(["complete", "missed"]);
  });
});
