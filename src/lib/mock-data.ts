// Static mock data for pre-Supabase-wiring development (main view task,
// brief §11 step 3: "main view rendering (static data)"). Mirrors
// scripts/seed.ts's five design-reference example habits so the real
// engine + renderer can be exercised end to end without a live DB.

import { addDays, todayISO } from "@/lib/date";
import { generatePeriods } from "@/lib/engine/periods";
import type { Habit, HabitLog, ScheduleVersion, ScheduleParams } from "@/lib/types";

interface MockHabitDef {
  id: string;
  name: string;
  color: number;
  sortOrder: number;
  params: ScheduleParams;
  timesPerPeriod: number;
  targetRate: number;
}

const HABIT_DEFS: MockHabitDef[] = [
  { id: "brush-teeth", name: "Brush teeth", color: 3, sortOrder: 0, params: { type: "daily" }, timesPerPeriod: 2, targetRate: 0.85 },
  { id: "call-parents", name: "Call parents", color: 14, sortOrder: 1, params: { type: "weekly_days", groups: [[1], [3]] }, timesPerPeriod: 1, targetRate: 0.7 },
  {
    id: "shave",
    name: "Shave",
    color: 11,
    sortOrder: 2,
    params: { type: "weekly_days", groups: [[2, 3], [4, 5], [6, 7, 1]] },
    timesPerPeriod: 1,
    targetRate: 0.9,
  },
  { id: "gym", name: "Gym", color: 7, sortOrder: 3, params: { type: "weekly_any" }, timesPerPeriod: 3, targetRate: 0.75 },
  {
    id: "morning-run",
    name: "Morning run before work",
    color: 9,
    sortOrder: 4,
    params: { type: "weekly_days", groups: [[1], [2], [3], [4], [5]] },
    timesPerPeriod: 1,
    targetRate: 0.55,
  },
];

function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HISTORY_DAYS = 60;

export interface MockHabitBundle {
  habit: Habit;
  versions: ScheduleVersion[];
  logs: HabitLog[];
}

export function buildMockHabits(today: string = todayISO()): MockHabitBundle[] {
  const startDate = addDays(today, -HISTORY_DAYS);

  return HABIT_DEFS.map((def) => {
    const habit: Habit = {
      id: def.id,
      name: def.name,
      color: def.color,
      sortOrder: def.sortOrder,
      createdAt: `${startDate}T00:00:00Z`,
      archivedAt: null,
    };

    const versions: ScheduleVersion[] = [
      {
        id: `${def.id}-v1`,
        habitId: def.id,
        effectiveFrom: startDate,
        type: def.params.type,
        params: def.params,
        timesPerPeriod: def.timesPerPeriod,
        createdAt: `${startDate}T00:00:00Z`,
      },
    ];

    const rand = mulberry32(def.name.length * 1000 + def.sortOrder);
    const logs: HabitLog[] = [];

    // One log row per *period*, at its canonical start date (the same
    // convention the real app's own writes use — see DECISIONS.md).
    // Rolling per calendar day instead (as an earlier version of this
    // generator did) scatters rows across a multi-day period's dates,
    // which then keeps contributing to the period's sum even after an
    // in-app edit that only touches the start date — a real bug this
    // exact mismatch surfaced during interaction testing.
    const periods = generatePeriods(def.id, versions, startDate, today);
    for (const period of periods) {
      const roll = rand();
      if (roll < 0.04) {
        logs.push({ id: `${def.id}-${period.start}`, habitId: def.id, date: period.start, count: 0, isSkip: true, updatedAt: `${period.start}T00:00:00Z` });
        continue;
      }
      const hit = roll < def.targetRate;
      const count = hit ? period.requiredCount : rand() < 0.35 ? Math.max(1, Math.floor(rand() * period.requiredCount)) : 0;
      if (count > 0) {
        logs.push({ id: `${def.id}-${period.start}`, habitId: def.id, date: period.start, count, isSkip: false, updatedAt: `${period.start}T00:00:00Z` });
      }
    }

    return { habit, versions, logs };
  });
}
