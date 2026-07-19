"use client";

// The single renderer shared by the main weekly view, the detail view's
// history rows, and the creation sheet's live preview
// (spec/habit-tracker-dev-brief.md §6). Purely presentational: it turns a
// pre-computed WeekSegment[] into DOM, with no knowledge of habits,
// schedules, or Supabase — segment computation lives in
// src/lib/render/week-segments.ts.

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
  onSlotTap?: (segment: WeekSegment) => void;
}

const CLAMP_INSET = 14;

export function WeekRow({ segments, color, todayCol, countTextMode, cellSize = 35, gap = 8, onSlotTap }: WeekRowProps) {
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
          onTap={onSlotTap}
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
  onTap,
}: {
  segment: WeekSegment;
  cellSize: number;
  gap: number;
  todayCol: number | null;
  countTextMode: CountTextMode;
  onTap?: (segment: WeekSegment) => void;
}) {
  const width = cellSize * segment.span + gap * (segment.span - 1);
  const height = cellSize;

  if (segment.kind === "rest") {
    return <div className={`${styles.cell} ${styles.rest}`} style={{ width: cellSize, height }} />;
  }

  const background = fillBackground(segment.cappedSum, segment.requiredCount);
  const showText = shouldShowCountText(segment.requiredCount, countTextMode, segment.status);
  const textColor = countTextColor(segment.cappedSum, segment.requiredCount);
  const text = showText ? `${segment.cappedSum}/${segment.requiredCount}` : null;

  const baseClass = segment.kind === "pill" ? styles.pill : styles.cell;
  const fadeClass = segment.kind === "pill" ? `${segment.fadeL ? ` ${styles.fadeL}` : ""}${segment.fadeR ? ` ${styles.fadeR}` : ""}` : "";

  const handleClick = onTap ? () => onTap(segment) : undefined;

  return (
    <div
      className={`${baseClass}${fadeClass}`}
      style={{ width, height, background }}
      onClick={handleClick}
      role={onTap ? "button" : undefined}
      tabIndex={onTap ? 0 : undefined}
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
