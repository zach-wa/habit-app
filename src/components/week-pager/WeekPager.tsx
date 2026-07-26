"use client";

// Horizontal week-swipe paging (brief §7: "pages horizontally between
// weeks, swipe left/right, snap per week"). Native CSS scroll-snap rather
// than a hand-rolled pointer-gesture engine — this is pure paging, not
// drag-to-reorder, so the platform's own snap behavior is simpler and
// smoother than reimplementing it.
//
// Bounds: back to the oldest habit's earliest schedule data, forward
// 4 weeks past the current real-world week (revised from the brief's
// suggested 1-week default per explicit product decision).

import { useEffect, useRef, useState } from "react";
import { addDays, mondayOf } from "@/lib/date";
import styles from "./week-pager.module.css";

export interface WeekPagerProps {
  today: string;
  earliestWeekStart: string; // mondayOf(oldest habit's creation date), or today if no habits yet
  renderWeek: (weekStart: string) => React.ReactNode;
  onVisibleWeekChange?: (weekStart: string) => void;
}

const FORWARD_WEEKS = 4;

function buildWeeks(today: string, earliestWeekStart: string): string[] {
  const currentMonday = mondayOf(today);
  const weeks: string[] = [];
  let w = earliestWeekStart <= currentMonday ? earliestWeekStart : currentMonday;
  const last = addDays(currentMonday, FORWARD_WEEKS * 7);
  while (w <= last) {
    weeks.push(w);
    w = addDays(w, 7);
  }
  return weeks;
}

export function WeekPager({ today, earliestWeekStart, renderWeek, onVisibleWeekChange }: WeekPagerProps) {
  const [weeks] = useState(() => buildWeeks(today, earliestWeekStart));
  const currentMonday = mondayOf(today);
  const initialIndex = Math.max(0, weeks.indexOf(currentMonday));

  const containerRef = useRef<HTMLDivElement>(null);
  const activeIndexRef = useRef(initialIndex);
  const scrollTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollLeft = initialIndex * el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleScroll() {
    const el = containerRef.current;
    if (!el || el.clientWidth === 0) return;
    if (scrollTimeout.current) clearTimeout(scrollTimeout.current);
    scrollTimeout.current = setTimeout(() => {
      const index = Math.round(el.scrollLeft / el.clientWidth);
      const clamped = Math.max(0, Math.min(weeks.length - 1, index));
      if (activeIndexRef.current !== clamped) {
        activeIndexRef.current = clamped;
        onVisibleWeekChange?.(weeks[clamped]);
      }
    }, 80);
  }

  return (
    <div ref={containerRef} className={styles.pager} onScroll={handleScroll}>
      {weeks.map((weekStart) => (
        <div key={weekStart} className={styles.page}>
          {renderWeek(weekStart)}
        </div>
      ))}
    </div>
  );
}
