import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorized } from "@/lib/auth/check-token";
import { mapHabit, mapLog, mapScheduleVersion, mapSettings } from "@/lib/supabase/mappers";
import { validateScheduleInput } from "@/lib/validation/schedule";
import type { Database } from "@/lib/types/database";

// Full snapshot for the initial page load and for reconciliation pulls
// (brief §2: optimistic local logging synced/reconciled with the server).
// ?since=YYYY-MM-DD optionally scopes the logs returned (the client's own
// pullRemote already only needs recent dates); omitted = full history,
// which the initial load needs for accurate all-time stats (best streak,
// total).
export async function GET(request: Request) {
  const token = request.headers.get("x-app-token");
  if (!isAuthorized(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const since = searchParams.get("since");

  const supabase = createAdminClient();

  const [habitsRes, versionsRes, logsQuery, settingsRes] = await Promise.all([
    supabase.from("habits").select("*"),
    supabase.from("schedule_versions").select("*"),
    (() => {
      let q = supabase.from("logs").select("*");
      if (since) q = q.gte("date", since);
      return q;
    })(),
    supabase.from("settings").select("*").eq("id", true).single(),
  ]);

  if (habitsRes.error || versionsRes.error || logsQuery.error || settingsRes.error) {
    return NextResponse.json({ error: "Failed to load data" }, { status: 500 });
  }

  return NextResponse.json({
    habits: habitsRes.data.map(mapHabit),
    versions: versionsRes.data.map(mapScheduleVersion),
    logs: logsQuery.data.map(mapLog),
    settings: mapSettings(settingsRes.data),
  });
}

// Creates a habit + its first schedule version (brief §9's "Create habit").
// `effectiveFrom` is supplied by the client (its own local "today"), not
// computed here — brief §2's "accept the date from the client" principle
// applies to schedule effective-dates too, not just log dates.
export async function POST(request: Request) {
  const token = request.headers.get("x-app-token");
  if (!isAuthorized(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const { name, color, effectiveFrom } = body as Record<string, unknown>;
  if (typeof name !== "string" || !name.trim()) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }
  if (!Number.isInteger(color) || (color as number) < 1 || (color as number) > 14) {
    return NextResponse.json({ error: "Invalid color" }, { status: 400 });
  }
  if (typeof effectiveFrom !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) {
    return NextResponse.json({ error: "Invalid effectiveFrom" }, { status: 400 });
  }
  const schedule = validateScheduleInput(body);
  if (!schedule) {
    return NextResponse.json({ error: "Invalid schedule" }, { status: 400 });
  }

  const supabase = createAdminClient();

  const { count } = await supabase.from("habits").select("*", { count: "exact", head: true });
  const sortOrder = typeof count === "number" ? count : 0;

  const { data: habit, error: habitError } = await supabase
    .from("habits")
    .insert({ name: name.trim(), color: color as number, sort_order: sortOrder })
    .select()
    .single();
  if (habitError || !habit) {
    return NextResponse.json({ error: "Failed to create habit" }, { status: 500 });
  }

  const { data: version, error: versionError } = await supabase
    .from("schedule_versions")
    .insert({
      habit_id: habit.id,
      effective_from: effectiveFrom,
      type: schedule.params.type,
      params: schedule.params as unknown as Database["public"]["Tables"]["schedule_versions"]["Insert"]["params"],
      times_per_period: schedule.timesPerPeriod,
    })
    .select()
    .single();
  if (versionError || !version) {
    // Roll back the habit row rather than leaving a schedule-less habit behind.
    await supabase.from("habits").delete().eq("id", habit.id);
    return NextResponse.json({ error: "Failed to create schedule" }, { status: 500 });
  }

  return NextResponse.json({ habit: mapHabit(habit), version: mapScheduleVersion(version) }, { status: 201 });
}
