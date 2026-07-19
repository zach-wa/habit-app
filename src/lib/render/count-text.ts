// Count-text visibility and ink color (spec/habit-tracker-dev-brief.md §6).
import type { CountTextMode } from "@/lib/types";
import type { PeriodStatus } from "@/lib/engine/status";

export function shouldShowCountText(requiredCount: number, mode: CountTextMode, status: PeriodStatus | null): boolean {
  if (requiredCount <= 1) return false;
  if (mode === "hidden") return false;
  if (status === null || status === "skipped" || status === "future") return false;
  if (mode === "current") return status === "open";
  return true; // "all": every multi-count slot, open or closed
}

// Translucent so the surface shows through: light ink under ~50% fill,
// dark ink at or above (the fill itself gets bright enough to need it).
export function countTextColor(cappedSum: number, requiredCount: number): string {
  const fraction = requiredCount > 0 ? cappedSum / requiredCount : 0;
  return fraction >= 0.5 ? "rgba(0,0,0,.42)" : "rgba(201,205,212,.5)";
}
