import { describe, expect, it } from "vitest";
import { buildSchedulePreview, formatRecurrenceLine } from "@/lib/render/schedule-preview";
import type { PreviewDraft } from "@/lib/render/schedule-preview";

describe("buildSchedulePreview — daily/weekly", () => {
  it("daily renders as one week row, entirely unfilled", () => {
    const draft: PreviewDraft = { params: { type: "daily" }, timesPerPeriod: 2 };
    const { weeks, capped } = buildSchedulePreview(draft, "2026-07-16");
    expect(weeks).toHaveLength(1);
    expect(capped).toBe(false);
    expect(weeks[0].segments.every((s) => s.cappedSum === 0)).toBe(true);
  });

  it("shows the WHOLE displayed week as real cells, not fake rest days before 'today' (regression: the synthetic version's effective_from must not be today itself)", () => {
    // Today (2026-07-16) is a Thursday, mid-week — a version whose
    // effective_from was naively set to today would only cover Th-Su,
    // leaving Mo-We with no period at all (rendering as rest dots).
    const draft: PreviewDraft = { params: { type: "daily" }, timesPerPeriod: 1 };
    const { weeks } = buildSchedulePreview(draft, "2026-07-16");
    expect(weeks[0].segments.every((s) => s.kind === "cell")).toBe(true);
    expect(weeks[0].segments.some((s) => s.kind === "rest")).toBe(false);
  });

  it("a wrapping weekly_days group shows BOTH fade fragments in the preview, matching the editor's own layout (regression: effective_from sitting exactly at the displayed week's Monday silently ate the previous week's wrap-in tail)", () => {
    // Su-Mo wrap group: Monday's tail fragment (fade-l) must be generated
    // from the *previous* week's instance, which needs effective_from to
    // sit at least a week before the displayed Monday.
    const draft: PreviewDraft = { params: { type: "weekly_days", groups: [[7, 1]] }, timesPerPeriod: 1 };
    const { weeks } = buildSchedulePreview(draft, "2026-07-16"); // Thursday, week of Jul 13
    const segments = weeks[0].segments;
    const monday = segments.find((s) => s.startCol === 0);
    const sunday = segments.find((s) => s.startCol === 6);
    expect(monday).toMatchObject({ kind: "pill", fadeL: true });
    expect(sunday).toMatchObject({ kind: "pill", fadeR: true });
  });

  it("weekly_any renders as one full-width pill, unfilled", () => {
    const draft: PreviewDraft = { params: { type: "weekly_any" }, timesPerPeriod: 3 };
    const { weeks } = buildSchedulePreview(draft, "2026-07-16");
    expect(weeks).toHaveLength(1);
    expect(weeks[0].segments).toEqual([expect.objectContaining({ kind: "pill", span: 7, cappedSum: 0 })]);
  });
});

describe("buildSchedulePreview — every_n", () => {
  it("a short period (10 days) needs 2 rows to show one period plus the next's start", () => {
    const draft: PreviewDraft = { params: { type: "every_n", n: 10, unit: "days", anchor: "2026-07-01" }, timesPerPeriod: 1 };
    const { weeks, capped } = buildSchedulePreview(draft, "2026-07-01");
    expect(weeks.length).toBeGreaterThanOrEqual(2);
    expect(weeks.length).toBeLessThanOrEqual(4);
    expect(capped).toBe(false);
  });

  it("a long period (e.g. every 3 months) is capped at 4 rows with capped=true", () => {
    const draft: PreviewDraft = { params: { type: "every_n", n: 3, unit: "months", anchor: "2026-01-01" }, timesPerPeriod: 1 };
    const { weeks, capped } = buildSchedulePreview(draft, "2026-01-01");
    expect(weeks).toHaveLength(4);
    expect(capped).toBe(true);
  });
});

describe("formatRecurrenceLine", () => {
  it("formats the every_n recurrence text", () => {
    const draft: PreviewDraft = { params: { type: "every_n", n: 3, unit: "months", anchor: "2026-01-01" }, timesPerPeriod: 1 };
    expect(formatRecurrenceLine(draft)).toBe("repeats every 3 months");
  });

  it("singularizes the unit for n=1", () => {
    const draft: PreviewDraft = { params: { type: "every_n", n: 1, unit: "weeks", anchor: "2026-01-01" }, timesPerPeriod: 1 };
    expect(formatRecurrenceLine(draft)).toBe("repeats every 1 week");
  });

  it("returns empty string for non-every_n types", () => {
    expect(formatRecurrenceLine({ params: { type: "daily" }, timesPerPeriod: 1 })).toBe("");
  });
});
