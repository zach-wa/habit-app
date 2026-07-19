"use client";

// The long-press menu (brief §5: "set exact count, mark/unmark skip") and
// the older-slot confirmation ("Set Tue Jul 14 to 2/2?") are the same
// component — this app's own call on an explicitly open question (§12:
// "the confirmation popover's exact wording/design is unspecified").
// Unified as: on the open/immediately-previous period, the stepper and
// skip toggle apply live, same instant feel as a direct tap; on an older
// slot, the same controls stage a value and require an explicit Confirm
// tap before anything actually changes — "deliberate edits allowed,
// accidental ones prevented" (§5), applied to the one control that can
// change history instead of gating the whole menu behind a yes/no step.

import { useState } from "react";
import { nextCount } from "@/lib/interaction/cycle";
import { formatFriendlyDate } from "@/lib/date";
import styles from "./slot-popover.module.css";

export interface SlotPopoverProps {
  date: string;
  requiredCount: number;
  currentCount: number;
  currentSkip: boolean;
  requiresConfirm: boolean;
  anchor: { top: number; left: number };
  onCommit: (count: number, isSkip: boolean) => void;
  onClose: () => void;
}

export function SlotPopover({ date, requiredCount, currentCount, currentSkip, requiresConfirm, anchor, onCommit, onClose }: SlotPopoverProps) {
  const [stagedCount, setStagedCount] = useState(currentCount);
  const [stagedSkip, setStagedSkip] = useState(currentSkip);

  function apply(count: number, isSkip: boolean) {
    setStagedCount(count);
    setStagedSkip(isSkip);
    if (!requiresConfirm) onCommit(count, isSkip);
  }

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <div className={styles.popover} style={{ top: anchor.top, left: anchor.left }}>
        {requiresConfirm && (
          <div className={styles.header}>
            Set {formatFriendlyDate(date)} to {stagedSkip ? "rest" : `${stagedCount}/${requiredCount}`}?
          </div>
        )}
        {requiredCount > 1 && (
          <div className={styles.row}>
            <span className={styles.rowLabel}>Count</span>
            <div className={styles.stepper}>
              <button className={styles.stepBtn} disabled={stagedCount <= 0} onClick={() => apply(Math.max(0, stagedCount - 1), false)}>
                −
              </button>
              <span className={styles.stepValue}>{stagedCount}</span>
              <button className={styles.stepBtn} disabled={stagedCount >= requiredCount} onClick={() => apply(Math.min(requiredCount, stagedCount + 1), false)}>
                +
              </button>
            </div>
          </div>
        )}
        {requiredCount <= 1 && (
          <div className={styles.row}>
            <span className={styles.rowLabel}>Done</span>
            <button className={`${styles.skipBtn} ${stagedCount > 0 ? styles.active : ""}`} style={{ width: 60, marginBottom: 0 }} onClick={() => apply(nextCount(stagedCount, 1), false)}>
              {stagedCount > 0 ? "Yes" : "No"}
            </button>
          </div>
        )}
        <button className={`${styles.skipBtn} ${stagedSkip ? styles.active : ""}`} onClick={() => apply(0, !stagedSkip)}>
          {stagedSkip ? "Unskip" : "Skip"}
        </button>
        {requiresConfirm && (
          <button
            className={styles.confirmBtn}
            onClick={() => {
              onCommit(stagedCount, stagedSkip);
              onClose();
            }}
          >
            Confirm
          </button>
        )}
      </div>
    </>
  );
}
