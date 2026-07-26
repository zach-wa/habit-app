"use client";

// The day/period editor (brief §9's "hardest component" — built last, per
// the brief's own suggested order). Renders from layoutEditorSegments
// (src/lib/editor/day-period-groups.ts), which already resolves merge
// state into cell/pill/rest segments with wrap fades — this component is
// "just" the interaction layer on top: tap a cell to toggle it on/off, tap
// a gap (dash) to merge, tap inside a pill at an internal day-boundary to
// split it back out.

import { isGapActive, layoutEditorSegments, type EditorDayState } from "@/lib/editor/day-period-groups";
import styles from "./habit-sheet.module.css";

const DAY_LABELS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const CELL = 36;
const GAP = 8;

export interface DayPeriodEditorProps {
  state: EditorDayState;
  onToggleDay: (col: number) => void;
  onToggleGap: (gapIndex: number) => void;
}

export function DayPeriodEditor({ state, onToggleDay, onToggleGap }: DayPeriodEditorProps) {
  const { dayOn, merged } = state;
  const segments = layoutEditorSegments(dayOn, merged);

  const wrapActive = isGapActive(dayOn, 6);
  const wrapDashed = wrapActive && !merged[6];

  return (
    <div>
      <div className={styles.edhdr}>
        <div className={styles.edhdrEg} />
        {DAY_LABELS.map((label, i) => (
          <div key={label} style={{ display: "flex" }}>
            <div className={styles.edhdrL}>{label}</div>
            {i < 6 && <div className={styles.edhdrG} />}
          </div>
        ))}
        <div className={styles.edhdrEg} />
      </div>

      <div className={styles.editor}>
        <EndGap tappable={wrapActive} dashed={wrapDashed} onClick={() => onToggleGap(6)} justify="flex-start" />
        {segments.map((seg, i) => (
          <span key={`${seg.startCol}-${seg.kind}`} style={{ display: "contents" }}>
            <Segment segment={seg} onToggleDay={onToggleDay} onToggleGap={onToggleGap} />
            {i < segments.length - 1 && <BetweenGap dayOn={dayOn} merged={merged} gapIndex={seg.startCol + seg.span - 1} onClick={onToggleGap} />}
          </span>
        ))}
        <EndGap tappable={wrapActive} dashed={wrapDashed} onClick={() => onToggleGap(6)} justify="flex-end" />
      </div>
    </div>
  );
}

function BetweenGap({ dayOn, merged, gapIndex, onClick }: { dayOn: boolean[]; merged: boolean[]; gapIndex: number; onClick: (i: number) => void }) {
  const active = isGapActive(dayOn, gapIndex);
  const dashed = active && !merged[gapIndex];
  return (
    <div className={styles.gap} onClick={active ? () => onClick(gapIndex) : undefined} style={{ cursor: active ? "pointer" : "default" }}>
      {dashed && <div className={styles.gapDash} />}
    </div>
  );
}

// `tappable` (both Su and Mo scheduled) must gate click-ability
// independently of `dashed` (currently unmerged) — the wrap gap needs to
// stay tappable even once merged, to toggle back to split, the same as
// every internal gap already does via BetweenGap. Conflating the two
// (gating onClick on `dashed` alone) was the bug: once merged, `dashed`
// goes false and the handler disappeared entirely, making the wrap gap
// permanently un-splittable.
function EndGap({ tappable, dashed, onClick, justify }: { tappable: boolean; dashed: boolean; onClick: () => void; justify: "flex-start" | "flex-end" }) {
  return (
    <div className={styles.endgap} onClick={tappable ? onClick : undefined} style={{ justifyContent: justify, cursor: tappable ? "pointer" : "default" }}>
      {dashed && <div className={styles.gapDash} />}
    </div>
  );
}

function Segment({
  segment,
  onToggleDay,
  onToggleGap,
}: {
  segment: ReturnType<typeof layoutEditorSegments>[number];
  onToggleDay: (col: number) => void;
  onToggleGap: (gapIndex: number) => void;
}) {
  const width = CELL * segment.span + GAP * (segment.span - 1);

  if (segment.kind === "rest") {
    return <div className={styles.erest} onClick={() => onToggleDay(segment.startCol)} style={{ cursor: "pointer" }} />;
  }

  if (segment.kind === "cell") {
    return <div className={styles.ecell} onClick={() => onToggleDay(segment.startCol)} style={{ cursor: "pointer" }} />;
  }

  // Pill: click near an edge toggles that day off; click an internal
  // day-boundary splits the pill there; anything else is inert (no
  // single "the whole pill" action is specified by the brief).
  const fadeClass = `${segment.fadeL ? ` ${styles.efadeL}` : ""}${segment.fadeR ? ` ${styles.efadeR}` : ""}`;
  return (
    <div className={`${styles.epill}${fadeClass}`} style={{ width, position: "relative" }}>
      {Array.from({ length: segment.span - 1 }, (_, k) => {
        const boundaryX = CELL * (k + 1) + GAP * k + GAP / 2;
        const gapIndex = segment.startCol + k;
        return (
          <div
            key={gapIndex}
            onClick={(e) => {
              e.stopPropagation();
              onToggleGap(gapIndex);
            }}
            style={{ position: "absolute", top: 0, bottom: 0, left: boundaryX - GAP / 2, width: GAP, cursor: "pointer" }}
          />
        );
      })}
    </div>
  );
}
