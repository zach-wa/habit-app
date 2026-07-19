# Decisions

Calls made where the brief and design reference didn't specify, per the
"decide, log it, keep moving" instruction. Grouped by area, newest last.

## Engine — period generation & scoring

**Schedule-version transition mid-period.** A period already "in flight"
under the old version at the moment of an edit finishes to its natural
close under the old version's rules. The new version only starts
generating periods from the next clean grid boundary after that — never a
fragment period, never two versions' periods overlapping the same date.
Concretely: `effectiveGenStart` in `src/lib/engine/periods.ts` computes,
per version, the date its own generation truly begins from:
- No previous version (habit just created): floor to that version's own
  natural grid boundary (Monday for weekly types, the date itself for
  daily, the anchor grid for every_n) — so a habit created mid-week still
  gets a real, governed period for the rest of that week/period instead of
  waiting for the next boundary.
- Previous version exists, and it has a period in flight at the new
  version's `effective_from`: defer to the day after that period closes.
- Previous version exists but nothing is in flight (effective_from lands
  exactly on a grid boundary, or — weekly_days only — on a rest day): use
  `effective_from` as-is, unfloored. Flooring here would walk the start
  backward past a date the previous version may already own, silently
  duplicating/overlapping a period between the two versions.

Covered by `src/lib/engine/__tests__/periods.test.ts`'s "schedule-version
boundary" block, including the rest-day case that specifically catches the
overlap bug the naive "always floor to Monday" version of this rule had.

**Skip is recorded on the period's canonical start date.** A skip is one
log row at `period.start`, `count: 0, is_skip: true`. Status lookup
(`computeStatus` in `src/lib/engine/status.ts`) only ever checks that one
date. The brief explicitly left the exact date choice open ("mark the
period's dates or a canonical first-date; your choice"); start date is
simplest and matches how `effective_from`/period boundaries are already
keyed. The *rendering* of a skipped multi-day period as per-day rest dots
(not one dot at the start date) is the renderer's job, not the engine's —
the engine just needs to expose which dates the period covers.

**A period's logged count is written against its start date too**, for any
non-daily schedule type. Since a pill is one tap target for its whole
period (brief §5), a single resulting count needs *some* date to live at;
using the period's start date keeps it consistent with the skip
convention above and avoids ambiguity for multi-day periods. (Daily habits
have no ambiguity — each day's count lives on that literal day, since
period = day.) This only affects where the logging UI (task 5) writes;
the engine's `sumCounts` already sums across every date in the period
regardless of which one(s) actually hold rows, so it's agnostic to this
choice if it's ever revisited.

**Rolling 30-day rate excludes skipped periods entirely** — neither
numerator nor denominator — the same "frozen, doesn't count against or for
you" treatment skips get in the streak calc. Not explicitly specified, but
the only reading consistent with skips being a deliberate, no-penalty
exclusion everywhere else in the model.

**Rolling rate returns `null`, not `0`, when there's nothing to score in
the window** (e.g. a habit created today, or a window that's entirely
skipped periods). `0/0` as a literal `0%` would misleadingly read as "you
failed every period," which isn't true — there were no scoreable periods
at all. The detail view (task 6) should render this as something like
"—" rather than "0%".

**An open (in-progress) period is included in the rolling rate** using
whatever's been logged so far, pro-rated by day-overlap same as any closed
period — no special-casing beyond what streaks give it. Unlike streaks
(where the open period must stay neutral so the number on screen doesn't
jump around mid-week), the rate is a backward-looking rolling stat where
"partial credit for partial progress" is already its whole design; there's
no equivalent reason to freeze it out.

## Logging interaction — the long-press popover

**One popover component serves both roles §5 describes separately** — "the
long-press menu" (set exact count, mark/unmark skip, on any past-or-open
slot) and "the confirmation popover" for older slots (`'Set Tue Jul 14 to
2/2?'`). §12 explicitly leaves this popover's exact design open, so:
`src/components/slot-popover/SlotPopover.tsx` is one component with a
`requiresConfirm` prop. On the open/immediately-previous period (direct-tap
territory), the stepper and skip toggle apply to the store live, same
instant feel as a plain tap, and the popover stays open for further
adjustments — exactly like the reference creation-sheet's stepper. On an
older slot, the same controls only stage a value locally; nothing reaches
the store until an explicit Confirm tap, and the header live-updates to
state the pending change ("Set Mon Jul 13 to 2/2?"/"...to rest?"). This
applies "deliberate edits allowed, accidental ones prevented" to the one
thing that can actually rewrite history, rather than gating the whole menu
behind an extra yes/no step even for the common, low-stakes case.

A real bug surfaced writing this: the page-level commit handler
unconditionally closed the popover after every write, which is correct
for the Confirm-button case but wrong for live-apply — it made the
stepper unusable past a single click. Fixed by having the popover own its
own close timing (Confirm explicitly closes; live-apply commits leave it
open, dismissed only by tapping outside). Caught via direct interaction
testing in the browser, not by type-checking or the unit suite, since it
was a UI-composition bug rather than a logic bug.

## Mock/seed data — log rows must respect the period-log convention too

**A schedule-agnostic "roll a random count per calendar day" generator is
wrong for any non-daily schedule type.** The engine (and the app's own
writes) treat a period's log as one row at its canonical start date
(§"Engine" above); a generator that instead rolls independently per
calendar day can scatter multiple nonzero rows across one multi-day
period. Both `src/lib/mock-data.ts` and `scripts/seed.ts` now generate one
row per *period* (via `generatePeriods`) at `period.start`, with a count
relative to that period's own `requiredCount` — not per day. The bug this
replaced was invisible in read-only rendering (the sum still looked
reasonable) and only surfaced once editing was exercised: setting a
period's count via the popover only ever touches the start date, so any
leftover rows on other dates within the same period kept contributing to
the sum, making an edit appear to silently "not take" or partially
revert.
