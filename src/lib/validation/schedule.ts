// Server-side validation for a schedule payload arriving from the
// creation/edit sheet. The client already constrains what the UI can
// produce, but API routes must not trust that — this is the boundary.

import type { DayIndex, ScheduleParams } from "@/lib/types";

export interface ScheduleInput {
  params: ScheduleParams;
  timesPerPeriod: number;
}

const DAY_INDEX_MIN = 1;
const DAY_INDEX_MAX = 7;

function isValidGroups(groups: unknown): groups is number[][] {
  if (!Array.isArray(groups) || groups.length === 0) return false;
  return groups.every((g) => Array.isArray(g) && g.length > 0 && g.every((d) => Number.isInteger(d) && d >= DAY_INDEX_MIN && d <= DAY_INDEX_MAX));
}

export function validateScheduleInput(body: unknown): ScheduleInput | null {
  if (!body || typeof body !== "object") return null;
  const { params, timesPerPeriod } = body as Record<string, unknown>;
  if (!Number.isInteger(timesPerPeriod) || (timesPerPeriod as number) < 1) return null;
  if (!params || typeof params !== "object") return null;
  const p = params as Record<string, unknown>;

  switch (p.type) {
    case "daily":
      return { params: { type: "daily" }, timesPerPeriod: timesPerPeriod as number };
    case "weekly_any":
      return { params: { type: "weekly_any" }, timesPerPeriod: timesPerPeriod as number };
    case "weekly_days": {
      if (!isValidGroups(p.groups)) return null;
      return { params: { type: "weekly_days", groups: p.groups as DayIndex[][] }, timesPerPeriod: timesPerPeriod as number };
    }
    case "every_n": {
      const n = p.n;
      const unit = p.unit;
      const anchor = p.anchor;
      if (!Number.isInteger(n) || (n as number) < 1) return null;
      if (unit !== "days" && unit !== "weeks" && unit !== "months") return null;
      if (typeof anchor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(anchor)) return null;
      return { params: { type: "every_n", n: n as number, unit, anchor }, timesPerPeriod: timesPerPeriod as number };
    }
    default:
      return null;
  }
}
