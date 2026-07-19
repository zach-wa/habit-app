// Detail-view stats (spec/habit-tracker-dev-brief.md §4): current/best
// streak live in streak.ts; this file has the other two — rolling 30-day
// rate and total completed periods.

import { addDays, daysBetween } from "@/lib/date";
import type { PeriodWithStatus } from "@/lib/engine/status";

// Skipped periods are excluded entirely from the rolling rate — neither
// numerator nor denominator — the same "frozen, doesn't count against or
// for you" treatment they get in the streak calc (a decision this brief
// left open; see DECISIONS.md). Future periods can't overlap a window
// ending today, so they're excluded naturally, not specially.
export function rollingRate(periodsAscending: PeriodWithStatus[], today: string, windowDays = 30): number | null {
  const windowStart = addDays(today, -(windowDays - 1));
  const windowEnd = today;

  let numerator = 0;
  let denominator = 0;

  for (const p of periodsAscending) {
    if (p.status === "skipped" || p.status === "future") continue;
    const overlapStart = p.start > windowStart ? p.start : windowStart;
    const overlapEnd = p.end < windowEnd ? p.end : windowEnd;
    if (overlapStart > overlapEnd) continue;

    const daysInWindow = daysBetween(overlapStart, overlapEnd) + 1;
    const periodLength = daysBetween(p.start, p.end) + 1;
    const frac = daysInWindow / periodLength;

    numerator += p.cappedSum * frac;
    denominator += p.requiredCount * frac;
  }

  if (denominator === 0) return null;
  return numerator / denominator;
}

export function totalCompleted(periodsAscending: PeriodWithStatus[]): number {
  return periodsAscending.filter((p) => p.status === "complete").length;
}

export type StatsUnit = "days" | "weeks" | "months" | "periods";

export function unitLabel(scheduleType: "daily" | "weekly_any" | "weekly_days" | "every_n", everyNUnit?: "days" | "weeks" | "months"): StatsUnit {
  if (scheduleType === "daily") return "days";
  if (scheduleType === "weekly_any" || scheduleType === "weekly_days") return "weeks";
  if (everyNUnit === "months") return "months";
  return "periods";
}
