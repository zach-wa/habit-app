// Domain types for the habit-tracker data model (spec/habit-tracker-dev-brief.md §3).
// The unifying rule: every schedule is a set of periods plus a required
// count per period. These four ScheduleParams variants are projections of
// that one idea onto the six user-facing schedule types (weekly_any is
// sugar for every_n(n=1, unit="weeks")).

export type ScheduleType = "daily" | "weekly_any" | "weekly_days" | "every_n";

// 1 = Monday ... 7 = Sunday, matching the brief's day-index convention.
export type DayIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface DailyParams {
  type: "daily";
}

export interface WeeklyAnyParams {
  type: "weekly_any";
}

export interface WeeklyDaysParams {
  type: "weekly_days";
  // Ordered list of day-index groups, e.g. [[1],[3]] for Mon & Wed, or
  // [[2,3],[4,5],[6,7,1]] for Tue-We / Th-Fr / Sa-Mo. Groups contain
  // consecutive day indices and may wrap Sunday(7) -> Monday(1); wrapped
  // days belong to the period that started the previous week.
  groups: DayIndex[][];
}

export type EveryNUnit = "days" | "weeks" | "months";

export interface EveryNParams {
  type: "every_n";
  n: number;
  unit: EveryNUnit;
  // Fixed-grid anchor (ISO date string). Periods tile forward from this
  // date and never move based on when the user actually logs.
  anchor: string;
}

export type ScheduleParams = DailyParams | WeeklyAnyParams | WeeklyDaysParams | EveryNParams;

export interface Habit {
  id: string;
  name: string;
  color: number; // 1-14, index into the fixed palette
  sortOrder: number;
  createdAt: string;
  archivedAt: string | null;
}

export interface ScheduleVersion {
  id: string;
  habitId: string;
  effectiveFrom: string; // ISO date
  type: ScheduleType;
  params: ScheduleParams;
  timesPerPeriod: number;
  createdAt: string;
}

export interface HabitLog {
  id: string;
  habitId: string;
  date: string; // ISO date
  count: number;
  isSkip: boolean;
  updatedAt: string;
}

export type CountTextMode = "hidden" | "current" | "all";

export interface Settings {
  countTextMode: CountTextMode;
}

// 14-color palette, index order matters (warm row then cool row) — the
// picker layout and the sole source of truth for color index -> hex.
export const PALETTE: readonly string[] = [
  "#e26a5f", "#e2894c", "#e0a94f", "#d6c05c", "#aec95f", "#79c778", "#5fc7b7",
  "#55bdd9", "#6fa8e8", "#8894ee", "#9d8cf0", "#ba7ee4", "#d873c4", "#e07a8b",
];

export function colorForIndex(index: number): string {
  const hex = PALETTE[index - 1];
  if (!hex) throw new Error(`Invalid palette color index: ${index}`);
  return hex;
}
