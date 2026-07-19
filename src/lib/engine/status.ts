// Period status (spec/habit-tracker-dev-brief.md §4).
//
// Skip convention (a decision this brief left open — see DECISIONS.md): a
// skip is recorded as a single log row on the period's canonical *start*
// date, count=0, is_skip=true. Status lookup only ever checks that one
// date — the renderer is what turns a skipped multi-day period into a row
// of per-day rest dots, not the engine.

import { addDays } from "@/lib/date";
import type { HabitLog } from "@/lib/types";
import type { Period } from "@/lib/engine/periods";

export type PeriodStatus = "future" | "open" | "complete" | "partial" | "missed" | "skipped";

export interface PeriodWithStatus extends Period {
  status: PeriodStatus;
  loggedSum: number; // raw sum across the period's dates, uncapped
  cappedSum: number; // loggedSum clamped to requiredCount
}

export function logsByDate(logs: HabitLog[]): Map<string, HabitLog> {
  const map = new Map<string, HabitLog>();
  for (const log of logs) map.set(log.date, log);
  return map;
}

function sumCounts(period: Period, byDate: Map<string, HabitLog>): number {
  let sum = 0;
  let d = period.start;
  while (d <= period.end) {
    sum += byDate.get(d)?.count ?? 0;
    d = addDays(d, 1);
  }
  return sum;
}

export function computeStatus(period: Period, byDate: Map<string, HabitLog>, today: string): PeriodWithStatus {
  const isSkipped = byDate.get(period.start)?.isSkip ?? false;
  const loggedSum = sumCounts(period, byDate);
  const cappedSum = Math.min(loggedSum, period.requiredCount);

  let status: PeriodStatus;
  if (isSkipped) {
    status = "skipped";
  } else if (period.start > today) {
    status = "future";
  } else if (period.start <= today && today <= period.end) {
    status = "open";
  } else if (cappedSum >= period.requiredCount) {
    status = "complete";
  } else if (cappedSum > 0) {
    status = "partial";
  } else {
    status = "missed";
  }

  return { ...period, status, loggedSum, cappedSum };
}

export function computeStatuses(periods: Period[], logs: HabitLog[], today: string): PeriodWithStatus[] {
  const byDate = logsByDate(logs);
  return periods.map((p) => computeStatus(p, byDate, today));
}
