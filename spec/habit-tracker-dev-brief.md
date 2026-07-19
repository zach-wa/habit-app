# Habit Tracker — Development Brief

**For:** Claude Code
**Deliverable:** A personal habit-tracking Progressive Web App for iPhone
**Companion file:** `design-reference.html` — the canonical visual spec. Every screen in this brief is rendered there in its final form with the exact CSS values. Where this document and that file disagree, the file wins for visual matters.

---

## 1. Product summary

A single-user habit tracker used daily on an iPhone, installed as a PWA from Safari (Add to Home Screen). The main view is a weekly grid: one row per habit, seven day-slots per row, Monday through Sunday. Habits are logged by tapping their slots. A detail view per habit shows streaks, stats, and infinitely scrolling history. Habits are created in a bottom sheet supporting six scheduling patterns, all reducible to one data model. Logging is also possible by voice through a Siri Shortcut that calls an API endpoint.

The design philosophy, which should guide any decision this brief doesn't cover: a calm, precise instrument, not a game. Dark background, neutral gray chrome, and the habit colors as the only color. The colored marks are the content; everything else recedes. No gamification, no badges, no streaks-at-risk nagging, no confetti.

## 2. Architecture

**Stack:** Next.js (App Router) on Vercel, Supabase (Postgres) for data, repository on GitHub. This mirrors the user's existing task-app stack deliberately.

**Single user, token auth.** No login screens, no Supabase Auth UI. A single secret token (environment variable) authorizes both the web client and the Siri endpoint. The web client stores the token after a one-time entry (a minimal gate screen on first load; remember it in IndexedDB/localStorage). All API routes and Supabase access go through Next.js server routes that check the token — do not expose Supabase keys client-side beyond what row-level security would make safe; simplest is to proxy everything through the server routes with the service key held server-side.

**PWA requirements:** web app manifest (standalone display, dark background color `#0b0c0e`, portrait orientation), service worker with an offline-first cache for the app shell, and optimistic local logging: taps must register instantly against a local store and sync to Supabase in the background, reconciling on reconnect. The app must be fully usable offline for logging; Siri-logged completions arrive on next sync. Last-write-wins per (habit, date) is acceptable conflict resolution for a single user.

**Siri endpoint:** `POST /api/log` accepting `{ token, habit: <name, case-insensitive fuzzy match>, date?: <ISO date, default today>, count?: <int, default +1> }`. Increments the log for that habit's period containing the date, respecting the cap (§5). Returns the new count and period state so the Shortcut can speak a confirmation ("Gym logged, 2 of 3 this week"). The user will build the Shortcut themselves; document the curl equivalent in the README.

**Timezone:** all "today" logic is device-local. Store completions as dates (not timestamps) in the user's timezone; the server endpoint should accept the date from the client rather than computing it, so Siri logs land on the right local day.

**Notifications are out of scope for v1.** Note in the README that the path is Web Push (supported for installed PWAs on iOS 16.4+) with a Vercel cron for conditional "only if not yet logged" reminders. Build nothing for it now.

## 3. Data model

The unifying rule, which the schema must encode: **every schedule is a set of periods plus a required count per period.** All six user-facing schedule types are projections of this.

**habits**: id, name, color (index 1–14 into the fixed palette), sort_order (manual, drag-reorder), created_at, archived_at (nullable — archiving hides from main view, preserves history).

**schedule_versions**: id, habit_id, effective_from (date), type, params (jsonb), times_per_period (int ≥ 1). A habit's schedule at any date is the version with the latest effective_from ≤ that date. **Editing a schedule never rewrites history**: it inserts a new version effective from today. Historical weeks render and score under the version active at the time. This is load-bearing — without it, changing "3×/week" to "daily" would retroactively convert past weeks into misses.

Schedule types and their params:

| type | params | meaning |
|---|---|---|
| `daily` | — | one period per day; times_per_period = X per day |
| `weekly_any` | — | one Monday–Sunday period; times_per_period = X per week |
| `weekly_days` | `groups`: ordered list of day-index groups, e.g. `[[1],[3]]` for Mon & Wed, `[[2,3],[4,5],[6,7,1]]` for Tue–We / Th–Fr / Sa–Mo | each group is one period; groups contain consecutive day indices (1=Mon…7=Sun) and may wrap Sunday→Monday, in which case the wrapped days belong to the period that started the previous week |
| `every_n` | `n`, `unit` (`days`\|`weeks`\|`months`), `anchor` (date) | fixed-grid periods tiling forward from the anchor. Days/weeks: periods of exactly n days / n×7 days. Months: calendar-month periods; `n=2` means two-calendar-month blocks anchored at the anchor's month (unequal lengths are fine) |

Notes: `weekly_any` is equivalent to `every_n(n=1, unit=weeks)` — implement `weekly_any` as sugar or as that record, but the creation sheet reaches it from two doors and both must produce identical behavior. Multi-day groups in `weekly_days` always have times_per_period = 1 in the UI for v1; the schema allows more — don't build UI for it. Anchoring for `every_n` is **fixed-grid, not elapsed-since-last-completion**: periods are predetermined by the anchor and never move when the user logs. (Elapsed mode is a possible future variant; do not build it.)

**logs**: id, habit_id, date, count (int ≥ 1), is_skip (bool). One row per (habit, date). For multi-per-day habits, count is the number logged that day. A period's completion = sum of counts across its dates, **capped at times_per_period** — the model stores what was tapped, but scoring and rendering clamp at the requirement; the UI never allows logging past the cap in the first place (§5).

**Skips:** a date marked is_skip contributes no count, renders as a rest day, and **freezes streaks** — a skipped period neither breaks nor extends a streak; the streak resumes counting on the next genuinely completed period. Skips are set deliberately via long-press menu, never automatically. A skip applies to the whole period containing that date for period-based habits (mark the period's dates or a canonical first-date; your choice, but rendering must treat the entire period as rest).

**settings** (single row): count_text_mode (`hidden` | `current` | `all`, default `current`).

## 4. Derived logic

**Period status**, computed per period from schedule version + logs: `future` (starts after today), `open` (contains today), `complete` (capped sum ≥ required), `partial` (0 < sum < required and period closed — a "soft miss"), `missed` (sum = 0 and closed), `skipped`, `rest` (for day-slots not covered by any period — only possible for `weekly_days` and `every_n`).

**Streaks** count consecutive satisfied periods in the schedule's own unit: daily habits → days; weekly_any → weeks; weekly_days → scheduled periods (for single-day groups this reads as scheduled occurrences); every_n → periods. The **current open period is always neutral**: it never breaks a streak while open — a streak of 5 stays 5 on Monday morning of an unlogged week and becomes 6 only when that week completes (or drops to 0 only after the week closes unfulfilled). Skipped periods are transparent (frozen, see above). Best streak is the historical maximum.

**Stats (detail view), exactly four:** current streak (headline), best streak, 30-day rate, total. The 30-day rate is **rolling** (last 30 calendar days, not calendar month), computed as `sum of capped completions ÷ sum of requirements` across periods overlapping the window (pro-rate periods that straddle the window edge by their days inside it) — partial completions earn **fractional credit** and the cap makes >100% impossible. Total is **completed periods** (not raw logs), labeled with the schedule's unit: "days" for daily, "weeks" for weekly, "months" for monthly every_n, "periods" otherwise. The current streak's unit label likewise: "day streak", "week streak", "period streak".

## 5. Logging interaction

Tapping a slot (circle or pill) **cycles** its count: 0 → 1 → … → required → 0. There is no way to log more than the requirement. For count-1 slots this is a simple toggle. Tap targets are the full slot; pills are one target for their whole period.

**Recency friction:** direct tap-to-cycle works only on slots whose period is open **or closed yesterday** (i.e., today and yesterday for daily habits; the current and immediately previous period for others). Older slots require **long-press → confirmation popover** ("Set Tue Jul 14 to 2/2?") to change — deliberate edits allowed, accidental ones prevented. Future slots are not tappable.

**Long-press menu** (on any past-or-open slot): set exact count, mark/unmark skip. Keep it to those two items.

Every state change is optimistic-local first, synced after.

## 6. Visual system

All tokens, again, live in `design-reference.html`; the semantics:

**Core tokens:** background `#0b0c0e`, socket `#1e2126`, hairline `#23262c`, text `#c9cdd4`, dim text `#5c626c`, faint `#282b31`, sheet background `#14161a`, editor-active `#2c3038`. Dark mode only — no light theme, ever.

**Palette** — 14 habit colors, index order matters (it's the picker layout, warm row then cool row):
`#e26a5f #e2894c #e0a94f #d6c05c #aec95f #79c778 #5fc7b7` / `#55bdd9 #6fa8e8 #8894ee #9d8cf0 #ba7ee4 #d873c4 #e07a8b`. The picker shows a small dim dot under colors already used by another habit (informational, never disabled).

**The rendering vocabulary** — every visual property means exactly one thing:

- A **socket** (filled circle/pill in socket gray) marks every scheduled slot, past, present, or future. Nothing is ever hollow/outlined.
- **Fill = completion.** Complete slots fill solid in the habit color. Partial counts use shade steps: `color-mix(in srgb, <color> P%, <socket>)` with P ≈ 33 for 1/3, 48 for 1/2, 60 for 2/3 — for other fractions interpolate in that spirit (roughly P = 25 + 45×fraction) and tune by eye; full completion is always the pure color, never a mix.
- **Time is positional, never stylistic.** No dimming, no outlines, no per-cell today treatment: everything left of the today column is past (an empty socket there reads as missed; a shade reads as a soft miss), everything right is future. Today lives in the header only.
- **Rest days** (no period covers the day): no socket — a 6px `faint` dot centered in the slot position, keeping grid rhythm. **Skipped** periods render identically to rest, per-day (a skipped week is seven day-position dots, never one floating dot).
- **Pills**: consecutive days of one period merge into a capsule (border-radius = half height). A period satisfied fills the whole pill; partial fills shade the whole pill.
- **Week seam**: a pill whose period continues past the visible week is cut square (radius 0 on that side) and **fades out over its last ~20px** (CSS mask, linear gradient to transparent). The continuation next week starts with the mirrored fade-in. A Monday belonging to the previous week's wrapped period renders as a one-cell fade-in fragment at the row's start. This fade is the only gradient in the app.
- **Count text**: shown only on slots with times_per_period > 1, governed globally by count_text_mode. `current`: only open periods. `all`: every multi-count slot, open or closed. Ink is translucent so the surface shows through: `rgba(201,205,212,.5)` when the fill fraction is below ~50%, `rgba(0,0,0,.42)` at or above. 10.5px, weight 600, tabular numerals, "1/2" format. **Placement: open periods center their text in the today column** (in a pill, horizontally centered on today's cell position, clamped a few px inside the pill's ends); closed pills (in `all` mode) center in the pill; single cells center in the cell.

## 7. Weekly view (main screen)

Layout at 390px reference width, 16px side padding. App header: month + year ("July **2026**" — month in text color weight 600, year dim), and a 30px socket-colored "+" circle, right-aligned.

Day header: seven 35px columns, gap 8px, offset by the 60px label column. Each column: two-letter day (Mo Tu We Th Fr Sa Su, 10px, dim) above a two-digit zero-padded date (11px, weight 600, dim), 5px apart. **Today**: both brighten to text color, and the date sits in a 22×18px chip (text-color background, dark background-colored numeral). The chip is the only today marker in the app.

Habit rows: 60px label column — habit name, 10px, dim, **left-justified**, line-height 1.3, wrapping to at most two lines, ellipsis beyond (CSS line-clamp). Then the seven 35px slots at 8px gap, rendered per §6. Row spacing ~9px vertical.

The grid **pages horizontally between weeks** (swipe left/right, snap per week). The today chip appears only on the actual current week; other weeks' headers show all-dim columns. Row order is manual: long-press a row to drag-reorder (persist sort_order). Tapping a habit's label navigates to its detail view; tapping slots logs (§5).

A documented backup layout exists (name above the row, 4–5px gap, 43px cells) — do not build it, but keep the row markup flexible enough that it isn't foreclosed.

## 8. Detail view

Navigation: 30px socket circles — back chevron left, edit pencil right. Title row: habit name 22px weight 600 left, schedule summary in dim 11px right ("2× per day", "3× per week / any days"). **No color swatch** — the content carries the color.

Stats row: current streak as a 44px weight-700 numeral **in the habit color**, its unit label ("day streak") in dim 11px beside it; then right-aligned, three quiet figures (15px values, 10px dim labels): best, 30-day %, total-with-unit. Definitions per §4.

Below: a day header of the same two-letter labels — but in the *faint* color, no dates, no today chip — aligned over the history columns. Then **History** (10px uppercase tracked section label — the one place that style survives), an infinitely-scrolling stack of week rows, newest first: a left-justified dim 10px week label ("Jul 13–19") in a 70px column, then the week rendered with **exactly the main view's renderer** — the top row is literally the current main-view row; daily habits show seven circles, period habits show their pills, skips show as day-position rest dots. Count text obeys the same global setting. Virtualize the list; generate weeks back to the habit's creation (render nothing before it).

## 9. Creation & edit sheet

A full-height bottom sheet (`#14161a`, 28px top radii, grab handle) over the dimmed main view. No title text. Components top to bottom — all interactive controls are **pill-shaped (999px radius) and 34px tall**, labels left, controls right-aligned:

1. **Name field**: pill, placeholder "New habit" in dim, autofocus on open.
2. **Color picker**: 2×7 grid of 36px swatches in palette order; selected swatch gets a double ring (sheet-bg gap + text-color ring); used-dots per §6.
3. **Frequency control**: full-width segmented pill — Daily | Weekly | Every… — active segment on `#2c3038`.
4. **Mode panel:**
   - *Daily*: one row, "Times per day" + stepper (default 1).
   - *Weekly*: a **full-width** sub-segmented pill — Specific days | Any days.
     - *Specific days* (default): the **day/period editor**. Seven 36px cells labeled Mo–Su in `editor-active` gray. Initial state: all seven on, a small vertical dash (2×12px, dim) in **all seven gaps — six internal plus the wrap gap**, which renders as a half-dash at both row ends (the space after Su and before Mo are the same gap). Interactions: tap a cell → toggles it off to a rest dot (and back); tap a dash → merges the two adjacent periods into one pill (the dash disappears); tap the interior of a pill at a day boundary → splits it there (dash reappears). Merging across the seam (either end-dash) wraps the period Su→Mo; the editor renders the wrap exactly as the main view does — fade-out after Su, the Mo cell as a fade-in fragment at row start. Off-days break pills naturally. The editor is the preview idiom: what it shows is what the week renders.
     - *Any days*: "Times per week" + stepper (default 3-ish; pick 2).
   - *Every…*: three rows — "Every" + stepper + unit pill (days ▾ / weeks / months); "Times per period" + stepper (default 1 — this is how 3×-per-month exists: every 1 month, ×3); "Starts" + date pill (default Today, tap for a date picker; this is the fixed-grid anchor).
5. **Preview**: label "Preview" in the same 13px dim style as the control labels; below it, on an app-background inset card, a live rendering using the real main-view components in the selected color, updating with every change. Daily/weekly: one week row. Every-N: enough rows to show one full period plus the start of the next, **capped at 4 rows**; beyond the cap, show the first 4 weeks and a small text line stating the recurrence ("repeats every 3 months").
6. **Create habit**: full-width text-color pill button, dark label. Disabled until name and color exist. Defaults make the fast path three actions: name, color, Create (= once daily).

**Edit mode** reuses the sheet (from the detail view's pencil), pre-populated, with two additional rows below Create: Archive (retire, keep history — reversible from a settings/archived list) and Delete (destructive, confirmation required, removes habit and logs). Schedule edits create a new schedule_version effective today (§3); make this explicit in the UI copy if the schedule changed: "Applies from today — history keeps its old schedule."

## 10. Settings

Minimal screen (gear or long-press on app header): the count-text three-way choice (Hidden / Current period / All periods), the archived-habits list with unarchive, and the API token display for setting up the Siri Shortcut. Nothing else.

## 11. Build order suggestion

1. Schema + seed script; 2. period/status/streak engine as pure functions with unit tests — **test the wrap, the version boundary, the streak-freeze, and the rolling-rate pro-rating**; 3. main view rendering (static data); 4. logging interactions + optimistic store + sync; 5. detail view; 6. creation sheet (editor last — it's the hardest component); 7. Siri endpoint; 8. PWA shell/manifest/offline; 9. settings.

## 12. Known gaps — decide or defer

These are the things the design process left open; none block starting, but flag each in the README as built:

- **App name and icon.** Undecided. Use a working title ("Weeks"?) and a placeholder icon (a 2×2 of palette circles on the dark background would be on-language); the user will supply the real one.
- **Empty state**: first launch with zero habits — a single centered line ("Add your first habit") plus the + button is enough; keep it in-voice (quiet, no illustration).
- **Past-date friction copy**: the confirmation popover's exact wording/design is unspecified; keep it a small in-place popover, not a modal.
- **Animations**: unspecified throughout. Default to restrained — a quick fill transition on tap (~150ms), sheet spring, week-swipe snap. Nothing celebratory.
- **Week-swipe bounds**: how far back/forward can the main view page? Suggest: back to the oldest habit's creation, forward one week only.
- **Date picker** for "Starts": use a native input or minimal custom; unspecified.
- **Haptics**: unavailable to PWAs in Safari — accepted limitation, noted so it isn't "debugged."
- **Deferred by decision**: notifications (§2), a yearly view of small circles, elapsed-mode every-N, per-period counts on multi-day groups, the name-above layout, multi-user auth.
