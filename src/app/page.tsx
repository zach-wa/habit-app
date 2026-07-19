"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { AppHeader } from "@/components/app-header/AppHeader";
import { WeekBoard } from "@/components/week-board/WeekBoard";
import { WeekPager } from "@/components/week-pager/WeekPager";
import { buildMockHabits } from "@/lib/mock-data";
import { mondayOf, todayISO } from "@/lib/date";
import { DEFAULT_COUNT_TEXT_MODE } from "@/lib/settings";

const noopSubscribe = () => () => {};

// "Today" depends on the client's own clock/timezone (brief §2: all "today"
// logic is device-local), which the server has no way to know — this is
// the standard useSyncExternalStore idiom for "render nothing until we know
// we're on the client," without the cascading-render effect+setState the
// lint config here specifically steers away from.
function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export default function Home() {
  const isClient = useIsClient();
  const today = isClient ? todayISO() : null;
  const habits = useMemo(() => (today ? buildMockHabits(today) : null), [today]);
  const [visibleWeek, setVisibleWeek] = useState<string | null>(null);

  const earliestWeekStart = useMemo(() => {
    if (!habits || habits.length === 0) return today;
    const oldest = habits.reduce((min, h) => (h.habit.createdAt < min ? h.habit.createdAt : min), habits[0].habit.createdAt);
    return mondayOf(oldest.slice(0, 10));
  }, [habits, today]);

  if (today === null || habits === null || earliestWeekStart === null) return null;

  return (
    <div style={{ maxWidth: 390, margin: "0 auto", padding: "20px 16px 40px" }}>
      <AppHeader weekStart={visibleWeek ?? mondayOf(today)} />
      <WeekPager
        today={today}
        earliestWeekStart={earliestWeekStart}
        onVisibleWeekChange={setVisibleWeek}
        renderWeek={(weekStart) => <WeekBoard habits={habits} weekStart={weekStart} today={today} countTextMode={DEFAULT_COUNT_TEXT_MODE} />}
      />
    </div>
  );
}
