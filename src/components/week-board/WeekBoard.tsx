"use client";

// The day-header + habit-rows content of one week page. The app header
// (month/year + "+") deliberately lives outside this component (see
// src/app/page.tsx) so it can stay visually fixed while WeekPager swipes
// the grid beneath it, updating only once the swipe settles on a new week.

import { useMemo } from "react";
import { DayHeader } from "@/components/day-header/DayHeader";
import { HabitRow } from "@/components/habit-row/HabitRow";
import { mondayOf } from "@/lib/date";
import { buildWeekSegments } from "@/lib/render/week-segments";
import { todayColumnIndex } from "@/lib/render/day-columns";
import { colorForIndex } from "@/lib/types";
import type { MockHabitBundle } from "@/lib/mock-data";
import type { CountTextMode } from "@/lib/types";

export interface WeekBoardProps {
  habits: MockHabitBundle[];
  weekStart: string;
  today: string;
  countTextMode: CountTextMode;
  onHabitClick?: (habitId: string) => void;
}

export function WeekBoard({ habits, weekStart, today, countTextMode, onHabitClick }: WeekBoardProps) {
  const isCurrentWeek = weekStart === mondayOf(today);
  const todayCol = isCurrentWeek ? todayColumnIndex(weekStart, today) : null;

  const rows = useMemo(
    () =>
      habits
        .filter((h) => !h.habit.archivedAt)
        .sort((a, b) => a.habit.sortOrder - b.habit.sortOrder)
        .map((h) => ({
          habit: h.habit,
          segments: buildWeekSegments(h.habit.id, h.versions, weekStart, h.logs, today),
        })),
    [habits, weekStart, today],
  );

  return (
    <div>
      <DayHeader weekStart={weekStart} today={today} showToday={isCurrentWeek} />
      {rows.map(({ habit, segments }) => (
        <HabitRow
          key={habit.id}
          name={habit.name}
          color={colorForIndex(habit.color)}
          segments={segments}
          todayCol={todayCol}
          countTextMode={countTextMode}
          onLabelClick={onHabitClick ? () => onHabitClick(habit.id) : undefined}
        />
      ))}
    </div>
  );
}
