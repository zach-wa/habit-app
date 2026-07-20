"use client";

// Detail view (brief §8). Read-only: history rows use the exact main-view
// renderer (WeekRow) but with no tap/long-press handlers wired up — the
// brief doesn't describe editing from here, only from the main board.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { FaintDayHeader } from "@/components/day-header/DayHeader";
import { WeekRow } from "@/components/week-row/WeekRow";
import { buildMockHabits } from "@/lib/mock-data";
import { addDays, mondayOf, todayISO, formatWeekLabel } from "@/lib/date";
import { buildWeekSegments } from "@/lib/render/week-segments";
import { formatScheduleSummary } from "@/lib/render/schedule-summary";
import { computeHabitStats } from "@/lib/engine/habit-stats";
import { colorForIndex } from "@/lib/types";
import { DEFAULT_COUNT_TEXT_MODE } from "@/lib/settings";
import styles from "./detail.module.css";

const noopSubscribe = () => () => {};
function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

const INITIAL_WEEKS = 12;
const BATCH_WEEKS = 12;

export default function HabitDetailPage() {
  const isClient = useIsClient();
  const today = isClient ? todayISO() : null;
  const bundles = useMemo(() => (today ? buildMockHabits(today) : null), [today]);

  if (today === null || bundles === null) return null;
  return <HabitDetailContent today={today} bundles={bundles} />;
}

function HabitDetailContent({ today, bundles }: { today: string; bundles: ReturnType<typeof buildMockHabits> }) {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const bundle = bundles.find((b) => b.habit.id === params.id);

  const [weeksLoaded, setWeeksLoaded] = useState(INITIAL_WEEKS);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const creationMonday = bundle ? mondayOf(bundle.habit.createdAt.slice(0, 10)) : today;
  const allWeekStarts = useMemo(() => {
    if (!bundle) return [];
    const weeks: string[] = [];
    let w = mondayOf(today);
    while (w >= creationMonday) {
      weeks.push(w);
      w = addDays(w, -7);
    }
    return weeks;
  }, [bundle, today, creationMonday]);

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

  if (!bundle) {
    return (
      <div style={{ maxWidth: 390, margin: "0 auto", padding: "20px 16px 40px" }}>
        <p style={{ color: "var(--dim-t)", fontSize: 13 }}>Habit not found.</p>
        <Link href="/" className={styles.btn} style={{ width: "auto", padding: "0 12px", display: "inline-flex" }}>
          Back
        </Link>
      </div>
    );
  }

  const { habit, versions, logs } = bundle;
  const color = colorForIndex(habit.color);
  const latestVersion = [...versions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1)).at(-1)!;
  const stats = computeHabitStats(habit.id, versions, logs, today, creationMonday);
  const unitSuffix = stats.unit === "days" ? "day" : stats.unit === "weeks" ? "week" : stats.unit === "months" ? "month" : "period";

  const visibleWeeks = allWeekStarts.slice(0, weeksLoaded);

  return (
    <div style={{ maxWidth: 390, margin: "0 auto", padding: "20px 16px 40px", "--c": color } as React.CSSProperties}>
      <div className={styles.nav}>
        <button className={styles.btn} onClick={() => router.push("/")} aria-label="Back">
          ‹
        </button>
        <button className={styles.btn} aria-label="Edit" disabled>
          ✎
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
          <div>
            <div className={styles.sideV}>{stats.bestStreak}</div>
            <div className={styles.sideK}>best</div>
          </div>
          <div>
            <div className={styles.sideV}>{stats.rollingRate === null ? "—" : `${Math.round(stats.rollingRate * 100)}%`}</div>
            <div className={styles.sideK}>30 days</div>
          </div>
          <div>
            <div className={styles.sideV}>{stats.total}</div>
            <div className={styles.sideK}>{stats.unit}</div>
          </div>
        </div>
      </div>

      <FaintDayHeader />
      <div className={styles.histhdr}>History</div>

      {visibleWeeks.map((weekStart) => {
        const segments = buildWeekSegments(habit.id, versions, weekStart, logs, today);
        return (
          <div key={weekStart} className={styles.wk}>
            <div className={styles.wlbl}>{formatWeekLabel(weekStart)}</div>
            <WeekRow segments={segments} color={color} todayCol={null} countTextMode={DEFAULT_COUNT_TEXT_MODE} cellSize={34} />
          </div>
        );
      })}

      {weeksLoaded < allWeekStarts.length && <div ref={sentinelRef} className={styles.sentinel} />}
    </div>
  );
}
