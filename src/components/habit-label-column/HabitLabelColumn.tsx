"use client";

// The habit-name column, rendered once outside WeekPager's horizontally-
// swiping pages (item 4: "the habit-name column should stay fixed/frozen
// during horizontal scroll" — swiping a week previously moved the whole
// page, labels included, since each page was a full WeekBoard with its own
// label column). WeekBoard still owns row order/filtering — visibleSortedHabits
// (src/lib/render/habit-rows.ts) is the single source both use, so this
// column's rows always line up 1:1 with whichever week page is visible.
//
// Also owns habit drag-reorder: a direct press-and-drag on a row (no
// long-press gate, unlike the board's tap-vs-long-press logging rule
// elsewhere — a habit row has no secondary long-press action to protect
// against accidentally triggering, so a small movement threshold alone is
// enough to distinguish "tap to open detail" from "drag to reorder").

import { useState } from "react";
import { DayHeader } from "@/components/day-header/DayHeader";
import { visibleSortedHabits, type WeekBoardHabit } from "@/lib/render/habit-rows";
import styles from "./habit-label-column.module.css";

const DRAG_THRESHOLD_PX = 6;
// Must match .lblRow's own box model (35px cell height + 9px margin top/bottom).
const ROW_HEIGHT_PX = 53;

export interface HabitLabelColumnProps {
  habits: WeekBoardHabit[];
  today: string;
  onHabitClick?: (habitId: string) => void;
  onReorder?: (orderedIds: string[]) => void;
  // Fired continuously during a drag (and with null on release/cancel) so
  // the day-grid beside this column can re-sort in step with the label
  // preview instead of only jumping to the new order once the drag ends —
  // without this, mid-drag the labels visibly desync from the circles/
  // pills they're supposed to be labeling.
  onDragPreview?: (orderedIds: string[] | null) => void;
}

interface DragState {
  habitId: string;
  fromIndex: number;
  toIndex: number;
  offsetY: number;
}

export function HabitLabelColumn({ habits, today, onHabitClick, onReorder, onDragPreview }: HabitLabelColumnProps) {
  const rows = visibleSortedHabits(habits);
  const [drag, setDrag] = useState<DragState | null>(null);

  function orderFor(fromIndex: number, toIndex: number): string[] {
    const order = rows.map((r) => r.habit.id);
    const [moved] = order.splice(fromIndex, 1);
    order.splice(toIndex, 0, moved);
    return order;
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>, habitId: string, fromIndex: number) {
    if (e.button !== 0) return;
    const startY = e.clientY;
    let dragging = false;
    let toIndex = fromIndex;

    function onMove(ev: PointerEvent) {
      const dy = ev.clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) < DRAG_THRESHOLD_PX) return;
        dragging = true;
      }
      const nextToIndex = Math.max(0, Math.min(rows.length - 1, fromIndex + Math.round(dy / ROW_HEIGHT_PX)));
      const toIndexChanged = nextToIndex !== toIndex;
      toIndex = nextToIndex;
      setDrag({ habitId, fromIndex, toIndex, offsetY: dy });
      // Only recompute/broadcast the preview order when the target slot
      // actually changes, not on every pixel of movement — the day-grid
      // re-sorting on every mousemove otherwise would re-derive every
      // row's segments for no visible difference.
      if (toIndexChanged) onDragPreview?.(orderFor(fromIndex, toIndex));
    }
    function cleanup() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    }
    function onUp() {
      cleanup();
      setDrag(null);
      if (dragging) {
        if (toIndex !== fromIndex) {
          onReorder?.(orderFor(fromIndex, toIndex));
        } else {
          onDragPreview?.(null);
        }
      } else {
        onDragPreview?.(null);
        onHabitClick?.(habitId);
      }
    }
    function onCancel() {
      cleanup();
      setDrag(null);
      onDragPreview?.(null);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }

  return (
    <div className={styles.col}>
      {/* Invisible but real DayHeader so this column's header-row height
          always matches the paged DayHeader's height exactly, even if its
          CSS changes later — no hand-tuned magic number to keep in sync. */}
      <div className={styles.headerSpacer} aria-hidden>
        <DayHeader weekStart={today} today={today} offsetLabel={false} />
      </div>
      {rows.map(({ habit }, i) => {
        let transform: string | undefined;
        let isDragged = false;
        if (drag) {
          if (i === drag.fromIndex) {
            isDragged = true;
            transform = `translateY(${drag.offsetY}px)`;
          } else if (drag.fromIndex < drag.toIndex && i > drag.fromIndex && i <= drag.toIndex) {
            transform = `translateY(-${ROW_HEIGHT_PX}px)`;
          } else if (drag.fromIndex > drag.toIndex && i >= drag.toIndex && i < drag.fromIndex) {
            transform = `translateY(${ROW_HEIGHT_PX}px)`;
          }
        }
        return (
          <div
            key={habit.id}
            className={styles.lblRow}
            style={{
              transform,
              zIndex: isDragged ? 2 : undefined,
              opacity: isDragged ? 0.85 : undefined,
              transition: isDragged ? "none" : "transform 150ms ease",
            }}
            onPointerDown={(e) => handlePointerDown(e, habit.id, i)}
          >
            <span className={styles.lbl}>{habit.name}</span>
          </div>
        );
      })}
    </div>
  );
}
