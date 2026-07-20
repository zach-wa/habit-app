import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorized } from "@/lib/auth/check-token";
import { mapScheduleVersion } from "@/lib/supabase/mappers";
import { matchHabitName } from "@/lib/quick-log/match-habit";
import { periodPhrase } from "@/lib/quick-log/period-phrase";
import { generatePeriods } from "@/lib/engine/periods";
import { todayISO } from "@/lib/date";

// The Siri endpoint (brief §2) — distinct from /api/logs (the web
// client's own log-write path, which already knows the habitId and sets
// an exact count). This one resolves a habit by fuzzy name and
// *increments* the period's count by `count` (default 1), capped at the
// requirement, then speaks a confirmation. Auth token travels in the body
// here, not a header — matching the brief's literal request shape, since
// the Shortcut builder controls the request format directly.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ success: false, error: "Invalid body" }, { status: 400 });
  }
  const { token, habit, date, count } = body as Record<string, unknown>;

  if (!isAuthorized(typeof token === "string" ? token : null)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  if (typeof habit !== "string" || !habit.trim()) {
    return NextResponse.json({ success: false, error: "habit is required" }, { status: 400 });
  }

  // Brief: "date?: default today." The Shortcut should always pass its own
  // device-local date (per §2's "accept the date from the client"
  // principle) — this server-side fallback only covers a Shortcut that
  // omits it, at the accepted risk of using the server's own clock near a
  // local midnight boundary.
  const targetDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayISO();
  const increment = Number.isInteger(count) ? (count as number) : 1;
  if (increment < 1) {
    return NextResponse.json({ success: false, error: "count must be a positive integer" }, { status: 400 });
  }

  const supabase = createAdminClient();

  const { data: habitRows, error: habitsError } = await supabase.from("habits").select("id,name").is("archived_at", null);
  if (habitsError) {
    return NextResponse.json({ success: false, error: "Failed to load habits" }, { status: 500 });
  }
  const matched = matchHabitName(habit, habitRows ?? []);
  if (!matched) {
    return NextResponse.json({ success: false, error: `No habit found matching "${habit}"` }, { status: 404 });
  }

  const { data: versionRows, error: versionsError } = await supabase.from("schedule_versions").select("*").eq("habit_id", matched.id);
  if (versionsError || !versionRows || versionRows.length === 0) {
    return NextResponse.json({ success: false, error: `${matched.name} has no schedule` }, { status: 400 });
  }
  const versions = versionRows.map(mapScheduleVersion);

  const periods = generatePeriods(matched.id, versions, targetDate, targetDate);
  const period = periods.find((p) => p.start <= targetDate && targetDate <= p.end);
  if (!period) {
    return NextResponse.json({ success: false, error: `${matched.name} has no period covering that date` }, { status: 400 });
  }

  // Read-modify-write against the period's canonical start-date row (the
  // same convention every other write path in this app uses — see
  // DECISIONS.md). Not wrapped in a transaction/conditional-update guard
  // against a concurrent write to the same row; accepted at this app's
  // single-user, occasional-Siri-command scale (same tradeoff /api/logs
  // makes for its own read-then-write).
  const { data: existing, error: selectError } = await supabase.from("logs").select("count").eq("habit_id", matched.id).eq("date", period.start).maybeSingle();
  if (selectError) {
    return NextResponse.json({ success: false, error: "Failed to read existing log" }, { status: 500 });
  }
  const currentCount = existing?.count ?? 0;
  const newCount = Math.min(period.requiredCount, currentCount + increment);

  const { error: writeError } = await supabase
    .from("logs")
    .upsert({ habit_id: matched.id, date: period.start, count: newCount, is_skip: false, updated_at: new Date().toISOString() }, { onConflict: "habit_id,date" });
  if (writeError) {
    return NextResponse.json({ success: false, error: "Failed to save log" }, { status: 500 });
  }

  const phrase = periodPhrase(versions.find((v) => v.id === period.versionId)?.type ?? "daily");
  const message = `${matched.name} logged, ${newCount} of ${period.requiredCount} ${phrase}`;

  return NextResponse.json({ success: true, habit: matched.name, count: newCount, required: period.requiredCount, message });
}
