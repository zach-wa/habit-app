import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorized } from "@/lib/auth/check-token";
import { mapHabit, mapScheduleVersion } from "@/lib/supabase/mappers";
import { validateScheduleInput } from "@/lib/validation/schedule";
import type { Database } from "@/lib/types/database";

// Updates a habit's name/color/archived state, and — if `schedule` is
// present in the body — inserts a *new* schedule version rather than
// mutating the existing one (brief §3: "editing a schedule never rewrites
// history... insert a new version effective from today"). `effectiveFrom`
// is required whenever `schedule` is present, supplied by the client for
// the same reason /api/habits' POST requires it (device-local "today").
export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/habits/[id]">) {
  const token = request.headers.get("x-app-token");
  if (!isAuthorized(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const { name, color, archived, schedule, effectiveFrom } = body as Record<string, unknown>;

  const supabase = createAdminClient();

  const habitPatch: Database["public"]["Tables"]["habits"]["Update"] = {};
  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Invalid name" }, { status: 400 });
    }
    habitPatch.name = name.trim();
  }
  if (color !== undefined) {
    if (!Number.isInteger(color) || (color as number) < 1 || (color as number) > 14) {
      return NextResponse.json({ error: "Invalid color" }, { status: 400 });
    }
    habitPatch.color = color as number;
  }
  if (archived !== undefined) {
    if (typeof archived !== "boolean") {
      return NextResponse.json({ error: "Invalid archived" }, { status: 400 });
    }
    habitPatch.archived_at = archived ? new Date().toISOString() : null;
  }

  if (Object.keys(habitPatch).length > 0) {
    const { error } = await supabase.from("habits").update(habitPatch).eq("id", id);
    if (error) return NextResponse.json({ error: "Failed to update habit" }, { status: 500 });
  }

  let newVersion = null;
  if (schedule !== undefined) {
    if (typeof effectiveFrom !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) {
      return NextResponse.json({ error: "Invalid effectiveFrom" }, { status: 400 });
    }
    // `validateScheduleInput` expects a flat { params, timesPerPeriod }
    // shape — that's exactly what POST /api/habits sends at its top level,
    // but PATCH's client (updateHabit) nests it under `schedule` instead
    // (to keep it alongside sibling fields like name/color/archived on the
    // same request). Passing the outer `body` here always failed
    // validation once a schedule change was actually included in an edit
    // (body.params/timesPerPeriod are undefined at the top level) — the
    // root cause of "Couldn't save. Try again." on any edit that changes
    // the schedule type (e.g. Daily -> Weekly), not a client-side glitch.
    const validated = validateScheduleInput(schedule);
    if (!validated) {
      return NextResponse.json({ error: "Invalid schedule" }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("schedule_versions")
      .insert({
        habit_id: id,
        effective_from: effectiveFrom,
        type: validated.params.type,
        params: validated.params as unknown as Database["public"]["Tables"]["schedule_versions"]["Insert"]["params"],
        times_per_period: validated.timesPerPeriod,
      })
      .select()
      .single();
    if (error || !data) {
      return NextResponse.json({ error: "Failed to save new schedule version" }, { status: 500 });
    }
    newVersion = mapScheduleVersion(data);
  }

  const { data: habit, error: fetchError } = await supabase.from("habits").select("*").eq("id", id).single();
  if (fetchError || !habit) {
    return NextResponse.json({ error: "Habit not found" }, { status: 404 });
  }

  return NextResponse.json({ habit: mapHabit(habit), version: newVersion });
}

// Destructive (brief §9: "Delete (destructive, confirmation required)" —
// the confirmation itself is a client-side concern; this route just
// executes it). Cascades to schedule_versions/logs via the schema's FKs.
export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/habits/[id]">) {
  const token = request.headers.get("x-app-token");
  if (!isAuthorized(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;

  const supabase = createAdminClient();
  const { error } = await supabase.from("habits").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: "Failed to delete habit" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
