import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorized } from "@/lib/auth/check-token";
import { mapLog } from "@/lib/supabase/mappers";

// The web client's own log-write path (brief §2's "sync to Supabase in the
// background"). Distinct from /api/log (singular — task 8, the Siri
// endpoint), which resolves a habit by fuzzy name and speaks a
// confirmation; this one already knows the habitId and just needs to
// upsert.
//
// Must honor the same last-write-wins-by-updatedAt contract
// InMemoryLogBackend enforces (src/lib/sync/in-memory-backend.ts) — an
// incoming write older than what's already stored is a no-op that returns
// the existing canonical row, not an overwrite. Implemented as a plain
// read-then-write rather than a single conditional SQL upsert: this is a
// single-user app with no meaningful concurrent-write volume, so the
// small race window isn't worth a Postgres function for.
export async function POST(request: Request) {
  const token = request.headers.get("x-app-token");
  if (!isAuthorized(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const { habitId, date, count, isSkip, updatedAt } = body as Record<string, unknown>;
  if (typeof habitId !== "string" || typeof date !== "string" || typeof count !== "number" || typeof isSkip !== "boolean" || typeof updatedAt !== "string") {
    return NextResponse.json({ error: "Missing or invalid fields" }, { status: 400 });
  }

  const supabase = createAdminClient();

  const { data: existing, error: selectError } = await supabase.from("logs").select("*").eq("habit_id", habitId).eq("date", date).maybeSingle();
  if (selectError) {
    return NextResponse.json({ error: "Failed to read existing log" }, { status: 500 });
  }

  if (existing && existing.updated_at >= updatedAt) {
    return NextResponse.json(mapLog(existing));
  }

  const { data: written, error: writeError } = await supabase
    .from("logs")
    .upsert({ habit_id: habitId, date, count, is_skip: isSkip, updated_at: updatedAt }, { onConflict: "habit_id,date" })
    .select()
    .single();

  if (writeError || !written) {
    return NextResponse.json({ error: "Failed to write log" }, { status: 500 });
  }

  return NextResponse.json(mapLog(written));
}
