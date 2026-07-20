"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header/AppHeader";
import { WeekBoard, type WeekBoardHabit } from "@/components/week-board/WeekBoard";
import { WeekPager } from "@/components/week-pager/WeekPager";
import { SlotPopover } from "@/components/slot-popover/SlotPopover";
import { buildMockHabits, type MockHabitBundle } from "@/lib/mock-data";
import { mondayOf, todayISO } from "@/lib/date";
import { DEFAULT_COUNT_TEXT_MODE } from "@/lib/settings";
import { InMemoryLogBackend } from "@/lib/sync/in-memory-backend";
import { useHabitSync } from "@/hooks/use-habit-sync";
import { nextCount } from "@/lib/interaction/cycle";
import type { WeekSegment } from "@/lib/render/week-segments";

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
  // Deliberately computed here, not inside HomeContent: useHabitSync holds
  // its store in a lazy useState initializer, which only ever runs on that
  // component's true first render. If HomeContent mounted before `today`
  // was known (i.e. before the client/server gate below resolves), it
  // would permanently hydrate from empty data. Gating the mount here —
  // rather than early-returning null from inside HomeContent after its
  // hooks already ran — guarantees HomeContent's first render always has
  // real data.
  const today = isClient ? todayISO() : null;
  const bundles = useMemo(() => (today ? buildMockHabits(today) : null), [today]);

  if (today === null || bundles === null) return null;
  return <HomeContent today={today} bundles={bundles} />;
}

interface ActivePopover {
  habitId: string;
  segment: WeekSegment;
  anchor: { top: number; left: number };
  requiresConfirm: boolean;
}

function HomeContent({ today, bundles }: { today: string; bundles: MockHabitBundle[] }) {
  const router = useRouter();
  const [visibleWeek, setVisibleWeek] = useState<string | null>(null);
  const [popover, setPopover] = useState<ActivePopover | null>(null);

  // TODO(task 8/Supabase wiring): swap for the real API-backed LogBackend
  // once credentials are available. 300ms latency makes the optimistic UI
  // actually visible to eyeball-verify against, rather than resolving too
  // fast to see the pending state at all.
  const [backend] = useState(() => new InMemoryLogBackend({ latencyMs: 300 }));

  const habitIds = useMemo(() => bundles.map((b) => b.habit.id), [bundles]);
  const initialLogs = useMemo(() => bundles.flatMap((b) => b.logs), [bundles]);
  const sinceDate = bundles.length > 0 ? bundles[0].habit.createdAt.slice(0, 10) : today;

  const { store, version } = useHabitSync(backend, habitIds, sinceDate, initialLogs);

  const habits: WeekBoardHabit[] = useMemo(() => bundles.map((b) => ({ habit: b.habit, versions: b.versions })), [bundles]);

  const earliestWeekStart = useMemo(() => {
    if (bundles.length === 0) return mondayOf(today);
    const oldest = bundles.reduce((min, h) => (h.habit.createdAt < min ? h.habit.createdAt : min), bundles[0].habit.createdAt);
    return mondayOf(oldest.slice(0, 10));
  }, [bundles, today]);

  function handleCycle(habitId: string, segment: WeekSegment) {
    const next = nextCount(segment.cappedSum, segment.requiredCount);
    store.setCount(habitId, segment.periodStart, next, new Date().toISOString());
  }

  function handleLongPress(habitId: string, segment: WeekSegment, anchor: { top: number; left: number }, directlyEditable: boolean) {
    setPopover({ habitId, segment, anchor, requiresConfirm: !directlyEditable });
  }

  // Writes only — doesn't close the popover. In live-apply mode (the open/
  // immediately-previous period) this fires on every stepper/skip tap, and
  // the popover should stay open for further adjustments, same as the
  // reference stepper; it's dismissed separately, by tapping outside. In
  // confirm mode, the Confirm button calls this and then closes explicitly.
  function handleCommit(count: number, isSkip: boolean) {
    if (!popover) return;
    const now = new Date().toISOString();
    if (isSkip) {
      store.setSkip(popover.habitId, popover.segment.periodStart, true, now);
    } else {
      store.setCount(popover.habitId, popover.segment.periodStart, count, now);
    }
  }

  return (
    <div style={{ maxWidth: 390, margin: "0 auto", padding: "20px 16px 40px" }}>
      <AppHeader weekStart={visibleWeek ?? mondayOf(today)} />
      <WeekPager
        today={today}
        earliestWeekStart={earliestWeekStart}
        onVisibleWeekChange={setVisibleWeek}
        renderWeek={(weekStart) => (
          <WeekBoard
            habits={habits}
            store={store}
            storeVersion={version}
            weekStart={weekStart}
            today={today}
            countTextMode={DEFAULT_COUNT_TEXT_MODE}
            onCycle={handleCycle}
            onLongPress={handleLongPress}
            onHabitClick={(habitId) => router.push(`/habit/${habitId}`)}
          />
        )}
      />
      {popover && (
        <SlotPopover
          date={popover.segment.periodStart}
          requiredCount={popover.segment.requiredCount}
          currentCount={popover.segment.cappedSum}
          currentSkip={popover.segment.status === "skipped"}
          requiresConfirm={popover.requiresConfirm}
          anchor={popover.anchor}
          onCommit={handleCommit}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
}
