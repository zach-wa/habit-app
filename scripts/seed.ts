// Dev-only seed script for a local/scratch Supabase project. Creates the
// five example habits from spec/design-reference.html with several weeks
// of semi-random log history for visual QA (streaks, partials, misses,
// skips all represented). Run with `npm run seed`.
import { config } from "dotenv";
config({ path: ".env.local" });
import { createClient } from "@supabase/supabase-js";
import { addDays, todayISO } from "@/lib/date";
import { generatePeriods } from "@/lib/engine/periods";
import type { ScheduleParams, ScheduleVersion } from "@/lib/types";
import type { Database } from "@/lib/types/database";

// This is a standalone dev script (run via plain Node/tsx, not inside
// Next's build), so it builds its own client rather than importing
// src/lib/supabase/admin.ts — that file imports "server-only", which
// throws unconditionally outside Next's webpack module graph.
function createAdminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set");
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}

const HABITS: Array<{
  name: string;
  color: number;
  sortOrder: number;
  type: ScheduleParams["type"];
  params: ScheduleParams;
  timesPerPeriod: number;
  targetRate: number; // rough probability of hitting the day's target, for seed variety
}> = [
  {
    name: "Brush teeth",
    color: 3,
    sortOrder: 0,
    type: "daily",
    params: { type: "daily" },
    timesPerPeriod: 2,
    targetRate: 0.85,
  },
  {
    name: "Call parents",
    color: 14,
    sortOrder: 1,
    type: "weekly_days",
    params: { type: "weekly_days", groups: [[1], [3]] },
    timesPerPeriod: 1,
    targetRate: 0.7,
  },
  {
    name: "Shave",
    color: 11,
    sortOrder: 2,
    type: "weekly_days",
    params: {
      type: "weekly_days",
      groups: [
        [2, 3],
        [4, 5],
        [6, 7, 1],
      ],
    },
    timesPerPeriod: 1,
    targetRate: 0.9,
  },
  {
    name: "Gym",
    color: 7,
    sortOrder: 3,
    type: "weekly_any",
    params: { type: "weekly_any" },
    timesPerPeriod: 3,
    targetRate: 0.75,
  },
  {
    name: "Morning run before work",
    color: 9,
    sortOrder: 4,
    type: "weekly_days",
    params: { type: "weekly_days", groups: [[1], [2], [3], [4], [5]] },
    timesPerPeriod: 1,
    targetRate: 0.55,
  },
];

// Small deterministic PRNG so re-running the seed produces the same data.
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HISTORY_DAYS = 50;

async function main() {
  const supabase = createAdminClient();
  const today = todayISO();
  const startDate = addDays(today, -HISTORY_DAYS);

  console.log(`Seeding against ${process.env.SUPABASE_URL}, today=${today}`);

  const { error: delLogs } = await supabase.from("logs").delete().neq("habit_id", "00000000-0000-0000-0000-000000000000");
  const { error: delVersions } = await supabase.from("schedule_versions").delete().neq("habit_id", "00000000-0000-0000-0000-000000000000");
  const { error: delHabits } = await supabase.from("habits").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  if (delLogs || delVersions || delHabits) {
    throw new Error(`Failed to clear existing data: ${JSON.stringify({ delLogs, delVersions, delHabits })}`);
  }

  for (const h of HABITS) {
    const { data: habit, error: habitErr } = await supabase
      .from("habits")
      .insert({ name: h.name, color: h.color, sort_order: h.sortOrder })
      .select()
      .single();
    if (habitErr || !habit) throw new Error(`Failed to insert habit ${h.name}: ${habitErr?.message}`);

    const { error: versionErr } = await supabase.from("schedule_versions").insert({
      habit_id: habit.id,
      effective_from: startDate,
      type: h.type,
      params: h.params as unknown as Database["public"]["Tables"]["schedule_versions"]["Insert"]["params"],
      times_per_period: h.timesPerPeriod,
    });
    if (versionErr) throw new Error(`Failed to insert schedule_version for ${h.name}: ${versionErr.message}`);

    const rand = mulberry32(h.name.length * 1000 + h.sortOrder);
    const logRows: { habit_id: string; date: string; count: number; is_skip: boolean }[] = [];

    // One log row per *period*, at its canonical start date — matching the
    // convention the real app's own writes use (see DECISIONS.md). Rolling
    // per calendar day instead scatters rows across a multi-day period's
    // dates, which then keeps contributing to the period's sum even after
    // an in-app edit that only touches the start date.
    const version: ScheduleVersion = {
      id: "seed-version",
      habitId: habit.id,
      effectiveFrom: startDate,
      type: h.type,
      params: h.params,
      timesPerPeriod: h.timesPerPeriod,
      createdAt: `${startDate}T00:00:00Z`,
    };
    const periods = generatePeriods(habit.id, [version], startDate, today);
    for (const period of periods) {
      const roll = rand();
      if (roll < 0.04) {
        // Occasional deliberate skip.
        logRows.push({ habit_id: habit.id, date: period.start, count: 0, is_skip: true });
        continue;
      }
      const hit = roll < h.targetRate;
      const count = hit ? period.requiredCount : rand() < 0.35 ? Math.max(1, Math.floor(rand() * period.requiredCount)) : 0;
      if (count > 0) {
        logRows.push({ habit_id: habit.id, date: period.start, count, is_skip: false });
      }
    }

    if (logRows.length > 0) {
      const { error: logsErr } = await supabase.from("logs").insert(logRows);
      if (logsErr) throw new Error(`Failed to insert logs for ${h.name}: ${logsErr.message}`);
    }

    console.log(`Seeded "${h.name}": ${logRows.length} log rows`);
  }

  const { error: settingsErr } = await supabase.from("settings").update({ count_text_mode: "current" }).eq("id", true);
  if (settingsErr) throw new Error(`Failed to update settings: ${settingsErr.message}`);

  console.log("Seed complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
