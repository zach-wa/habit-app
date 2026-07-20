"use client";

// The single renderer shared by the main weekly view, the detail view's
// history rows, and the creation sheet's live preview
// (spec/habit-tracker-dev-brief.md §6). Rendering is purely presentational
// (no knowledge of habits/schedules/Supabase — segment computation lives
// in src/lib/render/week-segments.ts); the gesture layer below it
// implements §5's logging interactions and is opt-in via props, since the
// detail-history and creation-preview usages of this component render
// read-only.

import { useRef } from "react";
import { fillBackground } from "@/lib/render/fill";
import { countTextColor, shouldShowCountText } from "@/lib/render/count-text";
import type { WeekSegment } from "@/lib/render/week-segments";
import type { CountTextMode } from "@/lib/types";
import styles from "./week-row.module.css";

export interface WeekRowProps {
  segments: WeekSegment[];
  color: string; // resolved hex, e.g. "#e0a94f"
  todayCol: number | null; // 0-6 if this row is the week containing today, else null
  countTextMode: CountTextMode;
  cellSize?: number;
  gap?: number;
  // periodStart values eligible for instant tap-to-cycle (brief §5's
  // recency friction: the open period, or the one immediately before it).
  directlyEditable?: Set<string>;
  onCycle?: (segment: WeekSegment) => void;
  onLongPress?: (segment: WeekSegment, anchor: { top: number; left: number }) => void;
}

const CLAMP_INSET = 14;
const LONG_PRESS_MS = 500;

export function WeekRow({ segments, color, todayCol, countTextMode, cellSize = 35, gap = 8, directlyEditable, onCycle, onLongPress }: WeekRowProps) {
  return (
    <div className={styles.days} style={{ "--gap": `${gap}px`, "--c": color } as React.CSSProperties}>
      {segments.map((seg) => (
        <Slot
          key={`${seg.startCol}-${seg.periodStart || "rest"}`}
          segment={seg}
          cellSize={cellSize}
          gap={gap}
          todayCol={todayCol}
          countTextMode={countTextMode}
          directlyEditable={directlyEditable}
          onCycle={onCycle}
          onLongPress={onLongPress}
        />
      ))}
    </div>
  );
}

function Slot({
  segment,
  cellSize,
  gap,
  todayCol,
  countTextMode,
  directlyEditable,
  onCycle,
  onLongPress,
}: {
  segment: WeekSegment;
  cellSize: number;
  gap: number;
  todayCol: number | null;
  countTextMode: CountTextMode;
  directlyEditable?: Set<string>;
  onCycle?: (segment: WeekSegment) => void;
  onLongPress?: (segment: WeekSegment, anchor: { top: number; left: number }) => void;
}) {
  const width = cellSize * segment.span + gap * (segment.span - 1);
  const height = cellSize;

  const elRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFiredRef = useRef(false);

  // Future slots and true rest days (no period at all) are never
  // interactive. A skipped slot's dot(s) can still be long-pressed (to
  // unskip), just never tapped directly. Read-only usages (detail-view
  // history, creation-sheet preview) pass no onCycle/onLongPress at all —
  // gate on that too, not just segment status, so those don't render as
  // (non-functional) role="button" tab stops.
  const isTappable = segment.status !== null && segment.status !== "future" && segment.status !== "skipped" && !!onCycle;
  const isLongPressable = segment.status !== null && segment.status !== "future" && !!onLongPress;
  const isDirect = isTappable && (directlyEditable?.has(segment.periodStart) ?? false);

  function clearTimer() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function handlePointerDown() {
    if (!isLongPressable || !onLongPress) return;
    longPressFiredRef.current = false;
    timerRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      const rect = elRef.current?.getBoundingClientRect();
      if (rect) onLongPress(segment, { top: rect.bottom + 6, left: rect.left });
    }, LONG_PRESS_MS);
  }

  function handlePointerUp() {
    clearTimer();
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return; // suppress the tap that follows a fired long-press
    }
    if (isDirect && onCycle) onCycle(segment);
  }

  function handlePointerLeaveOrCancel() {
    clearTimer();
  }

  if (segment.kind === "rest") {
    const restInteractive = segment.status === "skipped" && !!onLongPress;
    return (
      <div
        ref={elRef}
        className={`${styles.cell} ${styles.rest}`}
        style={{ width: cellSize, height }}
        onPointerDown={restInteractive ? handlePointerDown : undefined}
        onPointerUp={restInteractive ? handlePointerUp : undefined}
        onPointerLeave={restInteractive ? handlePointerLeaveOrCancel : undefined}
        onPointerCancel={restInteractive ? handlePointerLeaveOrCancel : undefined}
      />
    );
  }

  const background = fillBackground(segment.cappedSum, segment.requiredCount);
  const showText = shouldShowCountText(segment.requiredCount, countTextMode, segment.status);
  const textColor = countTextColor(segment.cappedSum, segment.requiredCount);
  const text = showText ? `${segment.cappedSum}/${segment.requiredCount}` : null;

  const baseClass = segment.kind === "pill" ? styles.pill : styles.cell;
  const fadeClass = segment.kind === "pill" ? `${segment.fadeL ? ` ${styles.fadeL}` : ""}${segment.fadeR ? ` ${styles.fadeR}` : ""}` : "";
  const interactive = isTappable || isLongPressable;

  return (
    <div
      ref={elRef}
      className={`${baseClass}${fadeClass}`}
      style={{ width, height, background }}
      onPointerDown={interactive ? handlePointerDown : undefined}
      onPointerUp={interactive ? handlePointerUp : undefined}
      onPointerLeave={interactive ? handlePointerLeaveOrCancel : undefined}
      onPointerCancel={interactive ? handlePointerLeaveOrCancel : undefined}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
    >
      {text && segment.kind === "cell" && (
        <span className={styles.numCell} style={{ color: textColor }}>
          {text}
        </span>
      )}
      {text && segment.kind === "pill" && (
        <span
          className={styles.numPill}
          style={{ color: textColor, left: pillTextLeft(segment, todayCol, cellSize, gap, width) }}
        >
          {text}
        </span>
      )}
    </div>
  );
}

// Open periods center their count text on today's day-column position
// within the pill; closed pills (mode: all) center within the pill itself.
function pillTextLeft(segment: WeekSegment, todayCol: number | null, cellSize: number, gap: number, pillWidth: number): number {
  if (segment.status === "open" && todayCol !== null) {
    const colStep = cellSize + gap;
    const rawLeft = (todayCol - segment.startCol) * colStep + cellSize / 2;
    return Math.max(CLAMP_INSET, Math.min(pillWidth - CLAMP_INSET, rawLeft));
  }
  return pillWidth / 2;
}
