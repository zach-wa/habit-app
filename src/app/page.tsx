"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header/AppHeader";
import { WeekBoard, type WeekBoardHabit } from "@/components/week-board/WeekBoard";
import { WeekPager } from "@/components/week-pager/WeekPager";
import { SlotPopover } from "@/components/slot-popover/SlotPopover";
import { TokenGate } from "@/components/token-gate/TokenGate";
import { HabitSheet } from "@/components/habit-sheet/HabitSheet";
import { mondayOf, todayISO } from "@/lib/date";
import { ApiLogBackend, fetchHabitsSnapshot, type HabitsSnapshot } from "@/lib/sync/api-backend";
import { useHabitSync } from "@/hooks/use-habit-sync";
import { nextCount } from "@/lib/interaction/cycle";
import type { WeekSegment } from "@/lib/render/week-segments";
import { loadSnapshotCache, saveSnapshotCache } from "@/lib/offline/storage";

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
  if (!isClient) return null;
  return <TokenGate>{(token) => <AuthedHome token={token} />}</TokenGate>;
}

function AuthedHome({ token }: { token: string }) {
  const [snapshot, setSnapshot] = useState<HabitsSnapshot | null>(null);
  const [offline, setOffline] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Brief §2: "the app must be fully usable offline for logging." A fetch
  // failure falls back to the last-known snapshot cached in localStorage
  // (see src/lib/offline/storage.ts) instead of a bare error screen — the
  // service worker (public/sw.js) covers the JS/CSS shell needed to boot
  // this far at all; this covers there being real data to render once it
  // has. Only shows the hard error state if there's truly nothing to fall
  // back on (first-ever load, offline, no prior cache).
  const load = useCallback(() => {
    fetchHabitsSnapshot(token).then(
      (data) => {
        setSnapshot(data);
        setOffline(false);
        setLoadError(null);
        saveSnapshotCache(data);
      },
      () => {
        const cached = loadSnapshotCache();
        if (cached) {
          setSnapshot(cached);
          setOffline(true);
        } else {
          setLoadError("Couldn't load your habits. Check your connection and reload.");
        }
      },
    );
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError) {
    return (
      <div style={{ maxWidth: 390, margin: "0 auto", padding: "40px 16px", color: "var(--dim-t)", fontSize: 13 }}>{loadError}</div>
    );
  }
  if (!snapshot) return null;

  // Gating the mount on real data (rather than letting HomeContent itself
  // handle a null snapshot) guarantees useHabitSync's lazy store
  // initializer — which only ever runs on its true first render — sees
  // real data the first time, not an empty placeholder.
  return <HomeContent today={todayISO()} snapshot={snapshot} token={token} onHabitsChanged={load} offline={offline} />;
}

interface ActivePopover {
  habitId: string;
  segment: WeekSegment;
  anchor: { top: number; left: number };
  requiresConfirm: boolean;
}

function HomeContent({
  today,
  snapshot,
  token,
  onHabitsChanged,
  offline,
}: {
  today: string;
  snapshot: HabitsSnapshot;
  token: string;
  onHabitsChanged: () => void;
  offline: boolean;
}) {
  const router = useRouter();
  const [visibleWeek, setVisibleWeek] = useState<string | null>(null);
  const [popover, setPopover] = useState<ActivePopover | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [backend] = useState(() => new ApiLogBackend(token));

  const habitIds = useMemo(() => snapshot.habits.map((h) => h.id), [snapshot]);
  const sinceDate = snapshot.habits.length > 0 ? snapshot.habits.reduce((min, h) => (h.createdAt < min ? h.createdAt : min), snapshot.habits[0].createdAt).slice(0, 10) : today;

  const { store, version } = useHabitSync(backend, habitIds, sinceDate, snapshot.logs);

  const habits: WeekBoardHabit[] = useMemo(
    () => snapshot.habits.map((habit) => ({ habit, versions: snapshot.versions.filter((v) => v.habitId === habit.id) })),
    [snapshot],
  );

  const earliestWeekStart = useMemo(() => {
    if (snapshot.habits.length === 0) return mondayOf(today);
    const oldest = snapshot.habits.reduce((min, h) => (h.createdAt < min ? h.createdAt : min), snapshot.habits[0].createdAt);
    return mondayOf(oldest.slice(0, 10));
  }, [snapshot, today]);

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
      <AppHeader weekStart={visibleWeek ?? mondayOf(today)} onPlusClick={() => setSheetOpen(true)} onTitleLongPress={() => router.push("/settings")} />
      {offline && <p style={{ fontSize: 11, color: "var(--dim-t)", margin: "-14px 2px 14px" }}>Offline — showing your last synced data</p>}
      {habits.length === 0 ? (
        <p style={{ textAlign: "center", color: "var(--dim-t)", fontSize: 13, marginTop: 60 }}>Add your first habit</p>
      ) : (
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
              countTextMode={snapshot.settings.countTextMode}
              onCycle={handleCycle}
              onLongPress={handleLongPress}
              onHabitClick={(habitId) => router.push(`/habit/${habitId}`)}
            />
          )}
        />
      )}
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
      {sheetOpen && (
        <HabitSheet
          key="new"
          token={token}
          today={today}
          usedColors={snapshot.habits.map((h) => h.color)}
          countTextMode={snapshot.settings.countTextMode}
          onClose={() => setSheetOpen(false)}
          onSaved={onHabitsChanged}
        />
      )}
    </div>
  );
}
