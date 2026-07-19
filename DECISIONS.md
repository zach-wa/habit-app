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
