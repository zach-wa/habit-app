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
  // false when a frozen HabitLabelColumn renders the name instead — see
  // WeekBoard's showLabels prop.
  showLabel?: boolean;
  onLabelClick?: () => void;
  directlyEditable?: Set<string>;
  onCycle?: (segment: WeekSegment) => void;
  onLongPress?: (segment: WeekSegment, anchor: { top: number; left: number }) => void;
}

export function HabitRow({ name, color, segments, todayCol, countTextMode, showLabel = true, onLabelClick, directlyEditable, onCycle, onLongPress }: HabitRowProps) {
  return (
    <div className={styles.row}>
      {showLabel && (
        <div className={styles.lbl} onClick={onLabelClick}>
          {name}
        </div>
      )}
      <WeekRow
        segments={segments}
        color={color}
        todayCol={todayCol}
        countTextMode={countTextMode}
        directlyEditable={directlyEditable}
        onCycle={onCycle}
        onLongPress={onLongPress}
      />
    </div>
  );
}
