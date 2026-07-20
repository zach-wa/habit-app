"use client";

import { useRef } from "react";
import { formatMonthYear } from "@/lib/render/day-columns";
import styles from "./app-header.module.css";

const LONG_PRESS_MS = 500;

// Settings access is "gear or long-press on app header" (brief §10) — long-
// press chosen to avoid adding a second visible icon next to "+". A real
// pointer-based hold (same 500ms convention as the board's own long-press
// gesture, WeekRow's Slot) rather than the `contextmenu` event: iOS Safari
// doesn't reliably fire `contextmenu` from a long-press on plain text.
export function AppHeader({ weekStart, onPlusClick, onTitleLongPress }: { weekStart: string; onPlusClick?: () => void; onTitleLongPress?: () => void }) {
  const { month, year } = formatMonthYear(weekStart);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firedRef = useRef(false);

  function handlePointerDown() {
    if (!onTitleLongPress) return;
    firedRef.current = false;
    timerRef.current = setTimeout(() => {
      firedRef.current = true;
      onTitleLongPress();
    }, LONG_PRESS_MS);
  }

  function clearTimer() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  return (
    <div className={styles.apphdr}>
      <div
        className={styles.month}
        onPointerDown={onTitleLongPress ? handlePointerDown : undefined}
        onPointerUp={onTitleLongPress ? clearTimer : undefined}
        onPointerLeave={onTitleLongPress ? clearTimer : undefined}
        onPointerCancel={onTitleLongPress ? clearTimer : undefined}
      >
        {month} <span>{year}</span>
      </div>
      <button className={styles.plus} onClick={onPlusClick} aria-label="Add habit">
        +
      </button>
    </div>
  );
}
