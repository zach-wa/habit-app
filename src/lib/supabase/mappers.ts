// Raw snake_case DB rows (src/lib/types/database.ts) -> camelCase domain
// types (src/lib/types.ts). Kept in one place so every API route maps
// consistently.

import type { Database } from "@/lib/types/database";
import type { Habit, HabitLog, ScheduleParams, ScheduleVersion } from "@/lib/types";

type HabitRow = Database["public"]["Tables"]["habits"]["Row"];
type ScheduleVersionRow = Database["public"]["Tables"]["schedule_versions"]["Row"];
type LogRow = Database["public"]["Tables"]["logs"]["Row"];

export function mapHabit(row: HabitRow): Habit {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    archivedAt: row.archived_at,
  };
}

export function mapScheduleVersion(row: ScheduleVersionRow): ScheduleVersion {
  return {
    id: row.id,
    habitId: row.habit_id,
    effectiveFrom: row.effective_from,
    type: row.type as ScheduleVersion["type"],
    params: row.params as unknown as ScheduleParams,
    timesPerPeriod: row.times_per_period,
    createdAt: row.created_at,
  };
}

export function mapLog(row: LogRow): HabitLog {
  return {
    id: row.id,
    habitId: row.habit_id,
    date: row.date,
    count: row.count,
    isSkip: row.is_skip,
    updatedAt: row.updated_at,
  };
}
