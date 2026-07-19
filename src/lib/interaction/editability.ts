// Recency friction (spec/habit-tracker-dev-brief.md §5): direct tap-to-
// cycle works only on the open period or the one immediately before it
// ("today and yesterday" is just what that rule looks like for a daily
// habit, where every period is one day). Everything else requires
// long-press -> confirm. Future periods are never tappable at all — they
// simply won't appear in the returned set (findIndex only ever locates
// 'open', never 'future').

import { addDays } from "@/lib/date";
import { generatePeriods } from "@/lib/engine/periods";
import { computeStatuses } from "@/lib/engine/status";
import type { HabitLog, ScheduleVersion } from "@/lib/types";

// Comfortably covers the "immediately previous period" even for the
// longest realistic every_n schedule (a several-month block) without
// having to know the habit's actual creation date.
const LOOKBACK_DAYS = 400;

export function directlyEditablePeriodStarts(habitId: string, versions: ScheduleVersion[], logs: HabitLog[], today: string): Set<string> {
  const rangeStart = addDays(today, -LOOKBACK_DAYS);
  const periods = generatePeriods(habitId, versions, rangeStart, today);
  const statuses = computeStatuses(periods, logs, today);

  const openIndex = statuses.findIndex((p) => p.status === "open");
  const result = new Set<string>();
  if (openIndex === -1) return result;
  result.add(statuses[openIndex].start);
  if (openIndex > 0) result.add(statuses[openIndex - 1].start);
  return result;
}
