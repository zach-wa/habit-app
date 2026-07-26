"use client";

// The day-header + habit-rows content of one week page. The app header
// (month/year + "+") deliberately lives outside this component (see
// src/app/page.tsx) so it can stay visually fixed while WeekPager swipes
// the grid beneath it, updating only once the swipe settles on a new week.

import { useMemo } from "react";
import { DayHeader } from "@/components/day-header/DayHeader";
import { HabitRow } from "@/components/habit-row/HabitRow";
import { mondayOf } from "@/lib/date";
import { buildWeekSegments, type WeekSegment } from "@/lib/render/week-segments";
import { directlyEditablePeriodStarts } from "@/lib/interaction/editability";
import { todayColumnIndex } from "@/lib/render/day-columns";
import { visibleSortedHabits, type WeekBoardHabit } from "@/lib/render/habit-rows";
import { colorForIndex } from "@/lib/types";
import type { LogSyncStore } from "@/lib/sync/log-store";
import type { HabitLog, CountTextMode } from "@/lib/types";

export type { WeekBoardHabit } from "@/lib/render/habit-rows";

export interface WeekBoardProps {
  habits: WeekBoardHabit[];
  store: LogSyncStore;
  storeVersion: number; // bump this (from useHabitSync) to force rows to recompute against fresh store state
  weekStart: string;
  today: string;
  countTextMode: CountTextMode;
  // false when a frozen HabitLabelColumn is rendered alongside the pager
  // instead — see src/app/page.tsx (item 4: "habit-name column should stay
  // fixed during horizontal scroll").
  showLabels?: boolean;
  onHabitClick?: (habitId: string) => void;
  onCycle?: (habitId: string, segment: WeekSegment) => void;
  onLongPress?: (habitId: string, segment: WeekSegment, anchor: { top: number; left: number }, directlyEditable: boolean) => void;
}

function storeLogsFor(store: LogSyncStore, habitId: string): HabitLog[] {
  return store
    .getAll()
    .filter((e) => e.habitId === habitId)
    .map((e) => ({ id: `${e.habitId}:${e.date}`, habitId: e.habitId, date: e.date, count: e.count, isSkip: e.isSkip, updatedAt: e.updatedAt }));
}

export function WeekBoard({ habits, store, storeVersion, weekStart, today, countTextMode, showLabels = true, onHabitClick, onCycle, onLongPress }: WeekBoardProps) {
  const isCurrentWeek = weekStart === mondayOf(today);
  const todayCol = isCurrentWeek ? todayColumnIndex(weekStart, today) : null;

  const rows = useMemo(
    () =>
      visibleSortedHabits(habits)
        .map(({ habit, versions }) => {
          const logs = storeLogsFor(store, habit.id);
          return {
            habit,
            segments: buildWeekSegments(habit.id, versions, weekStart, logs, today),
            directlyEditable: directlyEditablePeriodStarts(habit.id, versions, logs, today),
          };
        }),
    // storeVersion isn't read in the body — it's a deliberate cache-buster,
    // since storeLogsFor reads live mutable state off `store` that useMemo
    // can't otherwise see change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [habits, weekStart, today, store, storeVersion],
  );

  return (
    <div>
      <DayHeader weekStart={weekStart} today={today} showToday={isCurrentWeek} offsetLabel={showLabels} />
      {rows.map(({ habit, segments, directlyEditable }) => (
        <HabitRow
          key={habit.id}
          name={habit.name}
          color={colorForIndex(habit.color)}
          segments={segments}
          todayCol={todayCol}
          countTextMode={countTextMode}
          showLabel={showLabels}
          onLabelClick={onHabitClick ? () => onHabitClick(habit.id) : undefined}
          directlyEditable={directlyEditable}
          onCycle={onCycle ? (segment) => onCycle(habit.id, segment) : undefined}
          onLongPress={onLongPress ? (segment, anchor) => onLongPress(habit.id, segment, anchor, directlyEditable.has(segment.periodStart)) : undefined}
        />
      ))}
    </div>
  );
}
