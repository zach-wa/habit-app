// Detail view's schedule summary (brief §8 examples: "2× per day", "3×
// per week / any days"). weekly_days and every_n aren't given examples —
// formatted here in the same spirit, using the board's own 2-letter day
// labels for internal consistency rather than introducing a third date
// style alongside the board header and the popover's friendly-date format.

import type { ScheduleVersion } from "@/lib/types";

const DAY_LABELS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

function formatGroup(group: number[]): string {
  if (group.length === 1) return DAY_LABELS[group[0] - 1];
  const first = DAY_LABELS[group[0] - 1];
  const last = DAY_LABELS[group[group.length - 1] - 1];
  return `${first}–${last}`;
}

export function formatScheduleSummary(version: ScheduleVersion): string {
  const params = version.params;
  switch (params.type) {
    case "daily":
      return `${version.timesPerPeriod}× per day`;
    case "weekly_any":
      return `${version.timesPerPeriod}× per week / any days`;
    case "weekly_days":
      return params.groups.map(formatGroup).join(" / ");
    case "every_n": {
      const base = `Every ${params.n} ${params.unit}`;
      return version.timesPerPeriod > 1 ? `${base}, ${version.timesPerPeriod}× per period` : base;
    }
  }
}
