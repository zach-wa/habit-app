// Translates periods+status into the shared rendering vocabulary
// (spec/habit-tracker-dev-brief.md §6): one pure function that both the
// main weekly view, the detail view's history rows, and the creation
// sheet's live preview all call through the same WeekRow component.
//
// Key rule this file encodes: whether a period renders as a circle
// ("cell") or a capsule ("pill") depends on the period's *total* length,
// not how much of it is visible in this particular week — a 3-day group's
// one-day fragment at a week's edge is still a pill (with a fade), never a
// circle. A skipped period is the one exception: it always explodes into
// individual per-day rest dots, regardless of length.

import { addDays } from "@/lib/date";
import { generatePeriods } from "@/lib/engine/periods";
import { computeStatuses, type PeriodWithStatus } from "@/lib/engine/status";
import type { HabitLog, ScheduleVersion } from "@/lib/types";

export type SegmentKind = "cell" | "pill" | "rest";

export interface WeekSegment {
  kind: SegmentKind;
  startCol: number; // 0-6 (Mon-Sun) — where this segment starts within the visible week
  span: number; // number of day columns it covers within the visible week
  fadeL: boolean; // period continues before this week's Monday
  fadeR: boolean; // period continues past this week's Sunday
  status: PeriodWithStatus["status"] | null; // null for rest
  cappedSum: number;
  requiredCount: number;
  periodStart: string; // ISO — for open-period count-text placement (today's column) and keying
}

// Periods can extend a handful of days beyond a week's edges (a long
// weekly_days wrap group, or an every_n period spanning multiple weeks) —
// pad generation on both sides so those are never missed.
const PAD_DAYS = 8;

export function buildWeekSegments(habitId: string, versions: ScheduleVersion[], weekStart: string, logs: HabitLog[], today: string): WeekSegment[] {
  const weekEnd = addDays(weekStart, 6);
  const rangeStart = addDays(weekStart, -PAD_DAYS);
  const rangeEnd = addDays(weekEnd, PAD_DAYS);

  const periods = generatePeriods(habitId, versions, rangeStart, rangeEnd);
  const statuses = computeStatuses(periods, logs, today);

  // Map each of the week's 7 dates to the period covering it (if any).
  const dayPeriod: (PeriodWithStatus | null)[] = [];
  for (let col = 0; col < 7; col++) {
    const date = addDays(weekStart, col);
    const covering = statuses.find((p) => p.start <= date && date <= p.end) ?? null;
    dayPeriod.push(covering);
  }

  const segments: WeekSegment[] = [];
  let col = 0;
  while (col < 7) {
    const period = dayPeriod[col];

    if (!period) {
      segments.push({ kind: "rest", startCol: col, span: 1, fadeL: false, fadeR: false, status: null, cappedSum: 0, requiredCount: 0, periodStart: "" });
      col += 1;
      continue;
    }

    if (period.status === "skipped") {
      // Skips explode into individual per-day rest dots — never one merged shape.
      segments.push({ kind: "rest", startCol: col, span: 1, fadeL: false, fadeR: false, status: "skipped", cappedSum: 0, requiredCount: period.requiredCount, periodStart: period.start });
      col += 1;
      continue;
    }

    const isPill = period.start !== period.end;
    if (!isPill) {
      segments.push({ kind: "cell", startCol: col, span: 1, fadeL: false, fadeR: false, status: period.status, cappedSum: period.cappedSum, requiredCount: period.requiredCount, periodStart: period.start });
      col += 1;
      continue;
    }

    // Merge consecutive columns belonging to this same period.
    let span = 0;
    while (col + span < 7 && dayPeriod[col + span] === period) span += 1;
    segments.push({
      kind: "pill",
      startCol: col,
      span,
      fadeL: period.start < weekStart,
      fadeR: period.end > weekEnd,
      status: period.status,
      cappedSum: period.cappedSum,
      requiredCount: period.requiredCount,
      periodStart: period.start,
    });
    col += span;
  }

  return segments;
}
