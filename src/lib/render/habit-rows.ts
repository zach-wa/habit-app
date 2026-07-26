// Single source for "which habits, in what order" the weekly board shows —
// shared by WeekBoard (the paged day-grid) and HabitLabelColumn (the frozen
// label column rendered once, beside the pager) so the two never drift out
// of row-for-row alignment with each other.

import type { Habit, ScheduleVersion } from "@/lib/types";

export interface WeekBoardHabit {
  habit: Habit;
  versions: ScheduleVersion[];
}

export function visibleSortedHabits(habits: WeekBoardHabit[]): WeekBoardHabit[] {
  return habits.filter((h) => !h.habit.archivedAt).sort((a, b) => a.habit.sortOrder - b.habit.sortOrder);
}
