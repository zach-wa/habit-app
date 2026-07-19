// Streak calculation (spec/habit-tracker-dev-brief.md §4). A single forward
// pass over chronologically-ordered periods:
//   - complete   -> running += 1
//   - missed/partial -> running = 0
//   - skipped    -> running unchanged (frozen: neither breaks nor extends)
//   - open       -> running unchanged (the currently-open period is always
//                    neutral; it becomes +1 only once it actually closes)
//   - future     -> ignored entirely (not real yet)
// `current` is just the final running value — since open/future are no-ops
// and only ever trail the sequence, this naturally gives "the streak as of
// the last closed period" without a separate branch for it. `best` is the
// max running value seen at any point.

import type { PeriodWithStatus } from "@/lib/engine/status";

export interface StreakResult {
  current: number;
  best: number;
}

// `periodsAscending` must be sorted oldest-first (as generatePeriods returns).
export function computeStreak(periodsAscending: PeriodWithStatus[]): StreakResult {
  let running = 0;
  let best = 0;

  for (const p of periodsAscending) {
    if (p.status === "future") continue;
    if (p.status === "complete") {
      running += 1;
    } else if (p.status === "missed" || p.status === "partial") {
      running = 0;
    }
    // "skipped" and "open": no change — frozen / neutral respectively.
    if (running > best) best = running;
  }

  return { current: running, best };
}
