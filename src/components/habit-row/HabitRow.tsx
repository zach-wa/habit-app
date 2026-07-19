"use client";

import { WeekRow } from "@/components/week-row/WeekRow";
import type { WeekSegment } from "@/lib/render/week-segments";
import type { CountTextMode } from "@/lib/types";
import styles from "./habit-row.module.css";

export interface HabitRowProps {
  name: string;
  color: string;
  segments: WeekSegment[];
  todayCol: number | null;
  countTextMode: CountTextMode;
  onLabelClick?: () => void;
  onSlotTap?: (segment: WeekSegment) => void;
}

export function HabitRow({ name, color, segments, todayCol, countTextMode, onLabelClick, onSlotTap }: HabitRowProps) {
  return (
    <div className={styles.row}>
      <div className={styles.lbl} onClick={onLabelClick}>
        {name}
      </div>
      <WeekRow segments={segments} color={color} todayCol={todayCol} countTextMode={countTextMode} onSlotTap={onSlotTap} />
    </div>
  );
}
