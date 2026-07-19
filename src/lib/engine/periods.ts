// Period generation: the heart of the "every schedule is periods + a
// required count per period" model (spec/habit-tracker-dev-brief.md §3).
//
// Version-boundary rule (a real decision this brief left open — see
// DECISIONS.md): a schedule edit inserts a new version effective today.
// Whichever period was already "in flight" under the OLD version at that
// moment keeps running to its natural close under the old rules (this is
// what makes the currently-open period neutral and keeps history honest).
// The NEW version only starts generating periods from the next clean grid
// boundary after that in-flight period ends — never a fragment period, and
// never two versions' periods overlapping the same date.

import { addDays, daysBetween, mondayOf, monthStart } from "@/lib/date";
import type { ScheduleVersion } from "@/lib/types";

export interface Period {
  habitId: string;
  versionId: string;
  start: string; // ISO date, inclusive
  end: string; // ISO date, inclusive
  requiredCount: number;
  groupIndex: number | null; // weekly_days only: which group this period came from
}

interface DateRange {
  start: string;
  end: string;
}

function daysInPeriod(p: DateRange): number {
  return daysBetween(p.start, p.end) + 1;
}

// months-since-epoch-ish integer for calendar-month grid arithmetic.
function monthIndex(iso: string): number {
  const [y, m] = iso.split("-").map(Number);
  return y * 12 + (m - 1);
}

function monthIndexToISO(index: number): string {
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return `${y}-${String(m).padStart(2, "0")}-01`;
}

// The single period of `version`'s own grid that contains `date`. Only
// valid for daily/weekly_any/every_n, which cover every date by
// construction — weekly_days can have rest days with no covering period,
// so it's deliberately not handled here; use periodCoveringOrNull instead.
export function getPeriodCovering(version: ScheduleVersion, date: string): DateRange & { groupIndex: number | null } {
  const params = version.params;
  switch (params.type) {
    case "daily":
      return { start: date, end: date, groupIndex: null };
    case "weekly_any": {
      const start = mondayOf(date);
      return { start, end: addDays(start, 6), groupIndex: null };
    }
    case "weekly_days":
      throw new Error("getPeriodCovering: weekly_days can have rest days — use periodCoveringOrNull");
    case "every_n": {
      if (params.unit === "months") {
        const anchorMonth = monthIndex(monthStart(params.anchor));
        const dateMonth = monthIndex(monthStart(date));
        const periodIndex = Math.floor((dateMonth - anchorMonth) / params.n);
        const startMonth = anchorMonth + periodIndex * params.n;
        const start = monthIndexToISO(startMonth);
        const end = addDays(monthIndexToISO(startMonth + params.n), -1);
        return { start, end, groupIndex: null };
      }
      const periodLengthDays = params.unit === "weeks" ? params.n * 7 : params.n;
      const offset = daysBetween(params.anchor, date);
      const periodIndex = Math.floor(offset / periodLengthDays);
      const start = addDays(params.anchor, periodIndex * periodLengthDays);
      const end = addDays(start, periodLengthDays - 1);
      return { start, end, groupIndex: null };
    }
  }
}

// Null-safe variant that also handles weekly_days (null = rest day, no
// group covers `date`).
function periodCoveringOrNull(version: ScheduleVersion, date: string): (DateRange & { groupIndex: number | null }) | null {
  if (version.params.type === "weekly_days") {
    const monday = mondayOf(date);
    for (const w of [monday, addDays(monday, -7)]) {
      for (let gi = 0; gi < version.params.groups.length; gi++) {
        const group = version.params.groups[gi];
        const start = addDays(w, group[0] - 1);
        const end = addDays(start, group.length - 1);
        if (start <= date && date <= end) return { start, end, groupIndex: gi };
      }
    }
    return null;
  }
  return getPeriodCovering(version, date);
}

// The grid boundary at/before `date` under `version`'s own alignment
// (Monday for weekly types, the date itself for daily, the anchor grid for
// every_n). Used to floor a version's effective_from down to a clean start.
function naturalFloor(version: ScheduleVersion, date: string): string {
  if (version.params.type === "daily") return date;
  if (version.params.type === "weekly_any" || version.params.type === "weekly_days") return mondayOf(date);
  return getPeriodCovering(version, date).start;
}

// The end date of `prevVersion`'s in-flight period at the moment
// `cutoverDate` becomes active, or null if no period is in flight (either
// cutoverDate lands exactly on a grid boundary, or — weekly_days only —
// cutoverDate is a rest day under the old schedule).
function inFlightEndAt(prevVersion: ScheduleVersion, cutoverDate: string): string | null {
  if (prevVersion.params.type === "weekly_days") {
    let latestEnd: string | null = null;
    const monday = mondayOf(cutoverDate);
    for (const w of [monday, addDays(monday, -7)]) {
      for (const group of prevVersion.params.groups) {
        const start = addDays(w, group[0] - 1);
        const end = addDays(start, group.length - 1);
        if (start < cutoverDate && end >= cutoverDate) {
          if (latestEnd === null || end > latestEnd) latestEnd = end;
        }
      }
    }
    return latestEnd;
  }
  const p = getPeriodCovering(prevVersion, cutoverDate);
  return p.start < cutoverDate ? p.end : null;
}

// The ISO date from which `version` truly starts generating periods.
//
// - No previous version: floor to version's own natural grid boundary, so
//   a habit created mid-week still gets a real period covering the rest of
//   its creation week/period instead of waiting for the next boundary.
// - Previous version exists and has an in-flight period at effective_from:
//   defer to the grid boundary right after that period closes (itself
//   always already boundary-aligned, so re-flooring is a no-op safety net).
// - Previous version exists but nothing is in flight (effective_from lands
//   exactly on a boundary, or — weekly_days only — on a rest day): use
//   effective_from as-is, unfloored. Flooring here would walk genStart
//   backward past a date the previous version may have already generated
//   its own period for, retroactively duplicating/overlapping it.
function effectiveGenStart(prevVersion: ScheduleVersion | null, version: ScheduleVersion): string {
  if (!prevVersion) return naturalFloor(version, version.effectiveFrom);
  const inFlightEnd = inFlightEndAt(prevVersion, version.effectiveFrom);
  if (inFlightEnd === null) return version.effectiveFrom;
  return naturalFloor(version, addDays(inFlightEnd, 1));
}

function overlaps(a: DateRange, rangeStart: string, rangeEnd: string): boolean {
  return a.start <= rangeEnd && a.end >= rangeStart;
}

function generateForVersion(version: ScheduleVersion, genStart: string, genEndExclusive: string | null, rangeStart: string, rangeEnd: string): Period[] {
  const periods: Period[] = [];
  const params = version.params;

  if (params.type === "daily") {
    let d = genStart > rangeStart ? genStart : rangeStart;
    while (d <= rangeEnd && (genEndExclusive === null || d < genEndExclusive)) {
      periods.push({ habitId: "", versionId: version.id, start: d, end: d, requiredCount: version.timesPerPeriod, groupIndex: null });
      d = addDays(d, 1);
    }
    return periods;
  }

  if (params.type === "weekly_any") {
    let w = mondayOf(genStart) > mondayOf(rangeStart) ? mondayOf(genStart) : mondayOf(rangeStart);
    const lastMonday = mondayOf(rangeEnd);
    while (w <= lastMonday) {
      const start = w;
      const end = addDays(w, 6);
      if (start >= genStart && (genEndExclusive === null || start < genEndExclusive) && overlaps({ start, end }, rangeStart, rangeEnd)) {
        periods.push({ habitId: "", versionId: version.id, start, end, requiredCount: version.timesPerPeriod, groupIndex: null });
      }
      w = addDays(w, 7);
    }
    return periods;
  }

  if (params.type === "weekly_days") {
    const lowerMonday = mondayOf(genStart) > addDays(mondayOf(rangeStart), -7) ? mondayOf(genStart) : addDays(mondayOf(rangeStart), -7);
    const upperMonday = mondayOf(rangeEnd);
    let w = lowerMonday;
    while (w <= upperMonday) {
      for (let gi = 0; gi < params.groups.length; gi++) {
        const group = params.groups[gi];
        const start = addDays(w, group[0] - 1);
        const end = addDays(start, group.length - 1);
        if (start >= genStart && (genEndExclusive === null || start < genEndExclusive) && overlaps({ start, end }, rangeStart, rangeEnd)) {
          periods.push({ habitId: "", versionId: version.id, start, end, requiredCount: version.timesPerPeriod, groupIndex: gi });
        }
      }
      w = addDays(w, 7);
    }
    return periods;
  }

  // every_n. genStart is itself always a grid boundary (see
  // effectiveGenStart/naturalFloor), so when rangeStart falls after it, the
  // period covering rangeStart is guaranteed to start at or after genStart
  // too — no separate clamp-then-realign step needed.
  let cursor = genStart > rangeStart ? genStart : getPeriodCovering(version, rangeStart).start;
  let guard = 0;
  while (cursor <= rangeEnd && guard < 100_000) {
    guard++;
    const p = getPeriodCovering(version, cursor);
    if (p.start >= genStart && (genEndExclusive === null || p.start < genEndExclusive) && overlaps(p, rangeStart, rangeEnd)) {
      periods.push({ habitId: "", versionId: version.id, start: p.start, end: p.end, requiredCount: version.timesPerPeriod, groupIndex: null });
    }
    cursor = addDays(p.end, 1);
  }
  return periods;
}

// Generate every period overlapping [rangeStart, rangeEnd] across a
// habit's full version history. `versions` need not be pre-sorted.
export function generatePeriods(habitId: string, versions: ScheduleVersion[], rangeStart: string, rangeEnd: string): Period[] {
  const sorted = [...versions].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : a.effectiveFrom > b.effectiveFrom ? 1 : 0));
  const periods: Period[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const version = sorted[i];
    const prev = i > 0 ? sorted[i - 1] : null;
    const next = i + 1 < sorted.length ? sorted[i + 1] : null;
    const genStart = effectiveGenStart(prev, version);
    const genEndExclusive = next ? next.effectiveFrom : null;
    const versionPeriods = generateForVersion(version, genStart, genEndExclusive, rangeStart, rangeEnd);
    for (const p of versionPeriods) periods.push({ ...p, habitId });
  }

  periods.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  return periods;
}

// Dates within [rangeStart, rangeEnd] not covered by any period — renders
// as a rest dot. Only possible for weekly_days and every_n schedules.
export function restDaysInRange(habitId: string, versions: ScheduleVersion[], rangeStart: string, rangeEnd: string): Set<string> {
  const covered = new Set<string>();
  for (const p of generatePeriods(habitId, versions, rangeStart, rangeEnd)) {
    let d = p.start;
    while (d <= p.end) {
      covered.add(d);
      d = addDays(d, 1);
    }
  }
  const rest = new Set<string>();
  let d = rangeStart;
  while (d <= rangeEnd) {
    if (!covered.has(d)) rest.add(d);
    d = addDays(d, 1);
  }
  return rest;
}

export { periodCoveringOrNull, daysInPeriod };
