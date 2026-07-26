// Detail view's four stats (brief §4/§8), composed from the already-tested
// engine primitives — this file is just the wiring, not new logic.

import { generatePeriods } from "@/lib/engine/periods";
import { computeStatuses } from "@/lib/engine/status";
import { computeStreak } from "@/lib/engine/streak";
import { rollingRate, totalCompleted, unitLabel, type StatsUnit } from "@/lib/engine/stats";
import type { HabitLog, ScheduleVersion } from "@/lib/types";

export interface HabitStats {
  currentStreak: number;
  bestStreak: number;
  rollingRate: number | null; // 0..1, or null if nothing to score
  total: number;
  unit: StatsUnit;
}

export function computeHabitStats(habitId: string, versions: ScheduleVersion[], logs: HabitLog[], today: string, sinceDate: string, rateWindowDays = 30): HabitStats {
  const periods = generatePeriods(habitId, versions, sinceDate, today);
  const statuses = computeStatuses(periods, logs, today);
  const streak = computeStreak(statuses);

  const latest = [...versions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : a.effectiveFrom > b.effectiveFrom ? 1 : 0)).at(-1);
  const unit = latest ? unitLabel(latest.type, latest.params.type === "every_n" ? latest.params.unit : undefined) : "periods";

  return {
    currentStreak: streak.current,
    bestStreak: streak.best,
    rollingRate: rollingRate(statuses, today, rateWindowDays),
    total: totalCompleted(statuses),
    unit,
  };
}
