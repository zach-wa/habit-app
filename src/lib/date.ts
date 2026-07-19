// Pure, UTC-based ISO-date-string ("YYYY-MM-DD") arithmetic. All engine
// functions take "today" as an explicit parameter rather than reading the
// clock — that's what keeps the engine pure and unit-testable. The client
// computes device-local "today" once (todayISO) and threads it down.

import type { DayIndex } from "@/lib/types";

export function todayISO(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toISODate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISODate(d);
}

export function addMonths(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setUTCMonth(d.getUTCMonth() + n);
  return toISODate(d);
}

// 1 = Monday ... 7 = Sunday, matching the brief's day-index convention.
export function dayIndex(iso: string): DayIndex {
  const jsDay = parseISODate(iso).getUTCDay(); // 0 = Sunday ... 6 = Saturday
  return (jsDay === 0 ? 7 : jsDay) as DayIndex;
}

export function mondayOf(iso: string): string {
  return addDays(iso, -(dayIndex(iso) - 1));
}

export function weekDates(mondayIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(mondayIso, i));
}

// Inclusive day count between two ISO dates (b - a), b >= a.
export function daysBetween(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

export function compareISO(a: string, b: string): -1 | 0 | 1 {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function isBefore(a: string, b: string): boolean {
  return a < b;
}

export function isAfter(a: string, b: string): boolean {
  return a > b;
}

export function maxISO(a: string, b: string): string {
  return a > b ? a : b;
}

export function minISO(a: string, b: string): string {
  return a < b ? a : b;
}

// First day of the calendar month containing iso.
export function monthStart(iso: string): string {
  const [y, m] = iso.split("-");
  return `${y}-${m}-01`;
}

const WEEKDAY_LABELS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

export function weekdayLabel(iso: string): string {
  return WEEKDAY_LABELS[dayIndex(iso) - 1];
}

const WEEKDAY_LABELS_LONG = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

// "Tue Jul 14" — used by the recency-friction confirmation popover (brief
// §5's example wording), distinct from the board's terse 2-letter labels.
export function formatFriendlyDate(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${WEEKDAY_LABELS_LONG[dayIndex(iso) - 1]} ${MONTH_NAMES[Number(m) - 1]} ${Number(d)}`;
}

export function formatWeekLabel(mondayIso: string): string {
  const sunday = addDays(mondayIso, 6);
  const [, mm1, dd1] = mondayIso.split("-");
  const [, mm2, dd2] = sunday.split("-");
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const startLabel = `${monthNames[Number(mm1) - 1]} ${Number(dd1)}`;
  const endLabel = mm1 === mm2 ? String(Number(dd2)).padStart(2, "0") : `${monthNames[Number(mm2) - 1]} ${String(Number(dd2)).padStart(2, "0")}`;
  return `${startLabel}–${endLabel}`;
}
