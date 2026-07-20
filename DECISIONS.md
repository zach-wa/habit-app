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

## Creation/edit sheet — the day/period editor

**Internal editor state is two flat 7-element arrays (`dayOn`, `merged`),
not the `groups` array directly.** `groups` is derived on demand
(`deriveGroups`, `src/lib/editor/day-period-groups.ts`) for saving and
preview; the reverse (`editorStateFromGroups`) seeds the editor when
editing an existing habit. This maps 1:1 onto what the UI actually
renders — 7 cells, 7 gaps (the 7th being the Su→Mo wrap, split into two
5px end-pieces) — so every tap (toggle a day, toggle a gap) is a single
flip of one array element, and the pill/cell/fade layout is a pure
function of that state, independent of how it got there.

**A single cut in an otherwise-fully-merged 7-day loop produces one
7-day group re-anchored at the cut, not two groups.** This isn't a bug —
topologically, cutting one link in a closed loop yields one open chain;
two separate groups requires two cuts (two non-merged gaps). Documented
here because it's easy to eyeball as wrong without the trace (see the
test of the same name in `day-period-groups.test.ts`).

**Gap dashes render at every unmerged boundary between two scheduled
days, including ones adjacent to a wrap fade fragment** — a real
ambiguity in the design reference itself: its own "configured" example
HTML omits the dash on the gap immediately next to Monday's fade-l
fragment, which would be inconsistent (that gap is a genuine, tappable
period boundary; omitting its dash there but not elsewhere would make
the wrap fragment's own boundary silently non-obvious). Reference
inconsistency assumed to be an authoring omission, not intentional.

**The live preview reuses the real engine (`generatePeriods`/
`buildWeekSegments`) against a synthetic, log-free `ScheduleVersion`**
rather than duplicating period-layout logic — a not-yet-created habit is
just "a version with zero logs." This surfaced two real bugs from the
exact same root cause (the synthetic version's `effective_from` sitting
too close to the displayed range), both caught via live interaction
testing rather than unit tests initially, then covered with regression
tests afterward:
1. Setting `effective_from` to "today" cut off every day before today in
   the displayed week, rendering them as fake rest days instead of real
   (unfilled) cells.
2. Even after fixing that to the displayed week's Monday, a wrapping
   weekly_days group's tail fragment (e.g. Monday's fade-in fragment of a
   Sa-Su-Mo period) comes from the *previous* week's instance of that
   group — which never generates if `effective_from` sits exactly at the
   displayed week's start. Fixed by giving the synthetic version one full
   extra week of headroom before the displayed range. every_n is exempt
   from this padding — its `effective_from` is the user's real "Starts"
   date, and periods genuinely shouldn't exist before it.

Both bugs were specifically about the *preview's own synthetic version*,
not the real engine — the engine's actual version-boundary/mid-week-
creation behavior (§"Engine" above) was already correct and is what a
real "habit created mid-week" case in production live-tested cleanly
(the wrap group's tail fragment correctly does *not* appear for a
freshly-created habit, since last week's instance of that group predates
the habit's own existence — confirmed via a live create→verify→delete
pass against the real database).

## PWA shell — offline

**Offline persistence is plain `localStorage`, not IndexedDB**, despite
brief §2 saying "IndexedDB/localStorage" for the token specifically. The
two things that need to survive a reload — the last-known data snapshot
and any queued-but-unflushed log writes — are both small, infrequently-
written JSON blobs for a single user's habit set; IndexedDB's async,
transactional API buys nothing here that a synchronous `localStorage.
setItem` doesn't already give more simply. Revisit only if the data
volume genuinely grows past what's comfortable as one JSON blob.

**The service worker never touches `/api/*`.** Caching a GET to `/api/
habits` would risk silently serving stale data indefinitely if the cache
entry ever won a race against a live request; instead, `/api/*` always
hits the network and is allowed to fail loudly offline, and the
*client's own* localStorage snapshot-cache (a separate, deliberate
mechanism, not an accidental side effect of SW caching) is what actually
answers "what do I show when there's no network." This keeps "the shell
can boot offline" (service worker's job) and "there's real data to show
once it has" (client-side cache fallback) as two distinct, independently
reasoned-about mechanisms rather than one cache doing double duty badly.

Verified against a real dev-server-down scenario, not just a simulated
`fetch` rejection: with the Next.js process fully killed, the app still
booted (service worker served the cached shell), showed the
"Offline — showing your last synced data" banner with the last-synced
board state, accepted a tap that applied optimistically and persisted to
`localStorage`, and — once the server came back and the page reloaded —
auto-flushed that queued write and confirmed it landed in the real
database via direct query.
