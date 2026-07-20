// Creation-sheet live preview (brief §9.5): "a live rendering using the
// real main-view components... updating with every change." Rather than
// write new period-layout logic for the preview, this feeds a synthetic,
// log-free ScheduleVersion through the exact same generatePeriods/
// buildWeekSegments pipeline real habits use — the wrap/period math is
// already correct and tested, and a not-yet-created habit is just "a
// version with zero logs."

import { addDays, daysBetween, mondayOf } from "@/lib/date";
import { getPeriodCovering } from "@/lib/engine/periods";
import { buildWeekSegments, type WeekSegment } from "@/lib/render/week-segments";
import type { ScheduleParams } from "@/lib/types";

export interface PreviewDraft {
  params: ScheduleParams;
  timesPerPeriod: number;
}

export interface PreviewResult {
  weeks: { weekStart: string; segments: WeekSegment[] }[];
  capped: boolean; // true if the real pattern needed more than MAX_ROWS
}

const MAX_ROWS = 4;
const HABIT_ID = "__preview__";

// `today` is the real current date (drives status/open-detection and the
// displayed range for daily/weekly types). every_n instead ranges from its
// own "Starts" date, which the user may set in the past or future — the
// synthetic version's effective_from follows the same split, so a
// daily/weekly preview always shows its whole displayed week as covered
// (not fake rest days before "today" — a bug an earlier version of this
// had, see DECISIONS.md).
//
// One extra week of headroom before the displayed range, for weekly_days
// specifically: a wrapping group's "tail" fragment in the displayed week
// (e.g. Monday's fade-in fragment of a Sa-Su-Mo period) is generated from
// the *previous* week's instance of that group. If effective_from sits
// exactly at the displayed week's Monday, that previous-week instance
// never gets generated at all, and the wrap silently renders as if it
// doesn't wrap — a second, distinct bug this same "version starts too
// late" root cause produced (see DECISIONS.md).
function draftToVersion(draft: PreviewDraft, today: string) {
  const effectiveFrom = draft.params.type === "every_n" ? draft.params.anchor : addDays(mondayOf(today), -7);
  return {
    id: "__preview-version__",
    habitId: HABIT_ID,
    effectiveFrom,
    type: draft.params.type,
    params: draft.params,
    timesPerPeriod: draft.timesPerPeriod,
    createdAt: `${effectiveFrom}T00:00:00Z`,
  };
}

export function buildSchedulePreview(draft: PreviewDraft, today: string): PreviewResult {
  const version = draftToVersion(draft, today);
  const rangeAnchor = draft.params.type === "every_n" ? draft.params.anchor : today;
  const firstMonday = mondayOf(rangeAnchor);

  let rowsNeeded = 1;
  if (draft.params.type === "every_n") {
    // "Enough rows to show one full period plus the start of the next."
    const period = getPeriodCovering(version, rangeAnchor);
    const nextPeriodStart = addDays(period.end, 1);
    const showThrough = addDays(nextPeriodStart, 6); // a bit into the next period
    rowsNeeded = Math.ceil((daysBetween(firstMonday, showThrough) + 1) / 7);
  }

  const capped = rowsNeeded > MAX_ROWS;
  const rowCount = Math.min(rowsNeeded, MAX_ROWS);

  const weeks: PreviewResult["weeks"] = [];
  for (let i = 0; i < rowCount; i++) {
    const weekStart = addDays(firstMonday, i * 7);
    const segments = buildWeekSegments(HABIT_ID, [version], weekStart, [], today);
    weeks.push({ weekStart, segments });
  }

  return { weeks, capped };
}

export function formatRecurrenceLine(draft: PreviewDraft): string {
  if (draft.params.type !== "every_n") return "";
  const { n, unit } = draft.params;
  return `repeats every ${n} ${n === 1 ? unit.slice(0, -1) : unit}`;
}
