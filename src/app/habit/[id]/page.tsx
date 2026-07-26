"use client";

// Detail view (brief §8). History rows reuse the exact main-view renderer
// (WeekRow) and now share the same tap/long-press logging rules as the main
// board (today/yesterday direct, older = long-press + confirm) — wired via
// the same useHabitSync/SlotPopover pattern src/app/page.tsx uses.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { FaintDayHeader } from "@/components/day-header/DayHeader";
import { WeekRow } from "@/components/week-row/WeekRow";
import { SlotPopover } from "@/components/slot-popover/SlotPopover";
import { TokenGate } from "@/components/token-gate/TokenGate";
import { HabitSheet } from "@/components/habit-sheet/HabitSheet";
import { addDays, mondayOf, todayISO, formatWeekLabel } from "@/lib/date";
import { buildWeekSegments, type WeekSegment } from "@/lib/render/week-segments";
import { directlyEditablePeriodStarts } from "@/lib/interaction/editability";
import { formatScheduleSummary } from "@/lib/render/schedule-summary";
import { computeHabitStats } from "@/lib/engine/habit-stats";
import { nextCount } from "@/lib/interaction/cycle";
import { colorForIndex } from "@/lib/types";
import { ApiLogBackend, fetchHabitsSnapshot, type HabitsSnapshot } from "@/lib/sync/api-backend";
import { useHabitSync } from "@/hooks/use-habit-sync";
import { loadSnapshotCache, saveSnapshotCache } from "@/lib/offline/storage";
import styles from "./detail.module.css";

// Item 1: tapping the rate stat cycles through these three windows, in
// order, resetting to index 0 (30 days) every time the detail view is
// (re)opened — ephemeral component state, never persisted.
const RATE_WINDOWS: { days: number; label: string }[] = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
];

const noopSubscribe = () => () => {};
function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

const INITIAL_WEEKS = 12;
const BATCH_WEEKS = 12;

export default function HabitDetailPage() {
  const isClient = useIsClient();
  if (!isClient) return null;
  return <TokenGate>{(token) => <AuthedDetail token={token} />}</TokenGate>;
}

function AuthedDetail({ token }: { token: string }) {
  const [snapshot, setSnapshot] = useState<HabitsSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchHabitsSnapshot(token).then(
      (data) => {
        setSnapshot(data);
        setLoadError(null);
        saveSnapshotCache(data);
      },
      () => {
        const cached = loadSnapshotCache();
        if (cached) {
          setSnapshot(cached);
        } else {
          setLoadError("Couldn't load this habit. Check your connection and reload.");
        }
      },
    );
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError) {
    return <div style={{ maxWidth: 390, margin: "0 auto", padding: "40px 16px", color: "var(--dim-t)", fontSize: 13 }}>{loadError}</div>;
  }
  if (!snapshot) return null;
  return <HabitDetailContent today={todayISO()} snapshot={snapshot} token={token} onHabitsChanged={load} />;
}

function HabitDetailContent({ today, snapshot, token, onHabitsChanged }: { today: string; snapshot: HabitsSnapshot; token: string; onHabitsChanged: () => void }) {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { habit, versions, logs } = useMemo(() => {
    const h = snapshot.habits.find((candidate) => candidate.id === params.id);
    return {
      habit: h,
      versions: h ? snapshot.versions.filter((v) => v.habitId === h.id) : [],
      logs: h ? snapshot.logs.filter((l) => l.habitId === h.id) : [],
    };
  }, [snapshot, params.id]);

  const [weeksLoaded, setWeeksLoaded] = useState(INITIAL_WEEKS);
  const [editing, setEditing] = useState(false);
  const [rateWindowIndex, setRateWindowIndex] = useState(0);
  const [popover, setPopover] = useState<{ segment: WeekSegment; anchor: { top: number; left: number }; requiresConfirm: boolean } | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const [backend] = useState(() => new ApiLogBackend(token));

  const habitId = habit?.id;

  // A habit's true start date is the earliest schedule_versions.effective_from
  // for it, not habits.createdAt (a DB insert-time audit timestamp — see
  // src/app/page.tsx's identical fix for the full reasoning).
  const creationMonday = versions.length > 0 ? mondayOf(versions.reduce((min, v) => (v.effectiveFrom < min ? v.effectiveFrom : min), versions[0].effectiveFrom)) : today;

  const habitIds = useMemo(() => (habitId ? [habitId] : []), [habitId]);
  const { store } = useHabitSync(backend, habitIds, creationMonday, logs);

  const allWeekStarts = useMemo(() => {
    if (!habitId) return [];
    const weeks: string[] = [];
    let w = mondayOf(today);
    while (w >= creationMonday) {
      weeks.push(w);
      w = addDays(w, -7);
    }
    return weeks;
  }, [habitId, today, creationMonday]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setWeeksLoaded((n) => Math.min(allWeekStarts.length, n + BATCH_WEEKS));
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [allWeekStarts.length]);

  if (!habit) {
    return (
      <div style={{ maxWidth: 390, margin: "0 auto", padding: "20px 16px 40px" }}>
        <p style={{ color: "var(--dim-t)", fontSize: 13 }}>Habit not found.</p>
        <Link href="/" className={styles.btn} style={{ width: "auto", padding: "0 12px", display: "inline-flex" }}>
          Back
        </Link>
      </div>
    );
  }

  const color = colorForIndex(habit.color);
  const latestVersion = [...versions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1)).at(-1)!;
  // Read through the live sync store, not the static snapshot's `logs` —
  // same reasoning as WeekBoard's storeLogsFor: an optimistic tap here must
  // be reflected immediately, not just after the next full snapshot refetch.
  const liveLogs = store
    .getAll()
    .filter((e) => e.habitId === habit.id)
    .map((e) => ({ id: `${e.habitId}:${e.date}`, habitId: e.habitId, date: e.date, count: e.count, isSkip: e.isSkip, updatedAt: e.updatedAt }));
  const directlyEditable = directlyEditablePeriodStarts(habit.id, versions, liveLogs, today);
  const stats = computeHabitStats(habit.id, versions, liveLogs, today, creationMonday, RATE_WINDOWS[rateWindowIndex].days);
  const unitSuffix = stats.unit === "days" ? "day" : stats.unit === "weeks" ? "week" : stats.unit === "months" ? "month" : "period";

  const visibleWeeks = allWeekStarts.slice(0, weeksLoaded);

  function handleCycle(segment: WeekSegment) {
    const next = nextCount(segment.cappedSum, segment.requiredCount);
    store.setCount(habit!.id, segment.periodStart, next, new Date().toISOString());
  }

  function handleLongPress(segment: WeekSegment, anchor: { top: number; left: number }, editable: boolean) {
    setPopover({ segment, anchor, requiresConfirm: !editable });
  }

  function handleCommit(count: number, isSkip: boolean) {
    if (!popover) return;
    const now = new Date().toISOString();
    if (isSkip) {
      store.setSkip(habit!.id, popover.segment.periodStart, true, now);
    } else {
      store.setCount(habit!.id, popover.segment.periodStart, count, now);
    }
  }

  return (
    <div style={{ maxWidth: 390, margin: "0 auto", padding: "20px 16px 40px", "--c": color } as React.CSSProperties}>
      <div className={styles.nav}>
        <button className={styles.btn} onClick={() => router.push("/")} aria-label="Back">
          ‹
        </button>
        <button className={styles.btn} aria-label="Edit" onClick={() => setEditing(true)}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
            <circle cx="3" cy="8" r="1.4" fill="currentColor" />
            <circle cx="8" cy="8" r="1.4" fill="currentColor" />
            <circle cx="13" cy="8" r="1.4" fill="currentColor" />
          </svg>
        </button>
      </div>

      <div className={styles.title}>
        <div className={styles.hname}>{habit.name}</div>
        <div className={styles.sched}>{formatScheduleSummary(latestVersion)}</div>
      </div>

      <div className={styles.stats}>
        <div className={styles.bignum} style={{ color }}>
          {stats.currentStreak}
        </div>
        <div className={styles.bigunit}>
          {unitSuffix}
          <br />
          streak
        </div>
        <div className={styles.side}>
          <div className={styles.stat}>
            <div className={styles.sideV}>{stats.bestStreak}</div>
            <div className={styles.sideK}>best</div>
          </div>
          <div className={styles.stat} onClick={() => setRateWindowIndex((i) => (i + 1) % RATE_WINDOWS.length)} style={{ cursor: "pointer" }}>
            <div className={styles.sideV}>{stats.rollingRate === null ? "—" : `${Math.round(stats.rollingRate * 100)}%`}</div>
            <div className={styles.sideK}>{RATE_WINDOWS[rateWindowIndex].label}</div>
          </div>
          <div className={styles.stat}>
            <div className={styles.sideV}>{stats.total}</div>
            <div className={styles.sideK}>{stats.unit}</div>
          </div>
        </div>
      </div>

      <FaintDayHeader />
      <div className={styles.histhdr}>History</div>

      {visibleWeeks.map((weekStart) => {
        const segments = buildWeekSegments(habit.id, versions, weekStart, liveLogs, today);
        return (
          <div key={weekStart} className={styles.wk}>
            <div className={styles.wlbl}>{formatWeekLabel(weekStart)}</div>
            <WeekRow
              segments={segments}
              color={color}
              todayCol={null}
              countTextMode={snapshot.settings.countTextMode}
              cellSize={34}
              directlyEditable={directlyEditable}
              onCycle={handleCycle}
              onLongPress={(segment, anchor) => handleLongPress(segment, anchor, directlyEditable.has(segment.periodStart))}
            />
          </div>
        );
      })}

      {weeksLoaded < allWeekStarts.length && <div ref={sentinelRef} className={styles.sentinel} />}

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

      {editing && (
        <HabitSheet
          key={habit.id}
          token={token}
          today={today}
          usedColors={snapshot.habits.filter((h) => h.id !== habit.id).map((h) => h.color)}
          countTextMode={snapshot.settings.countTextMode}
          editing={{ habit, version: latestVersion }}
          onClose={() => setEditing(false)}
          onSaved={onHabitsChanged}
          onArchived={() => {
            onHabitsChanged();
            router.push("/");
          }}
          onDeleted={() => {
            onHabitsChanged();
            router.push("/");
          }}
        />
      )}
    </div>
  );
}
