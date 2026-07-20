import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorized } from "@/lib/auth/check-token";
import { mapHabit, mapLog, mapScheduleVersion } from "@/lib/supabase/mappers";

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

  const [habitsRes, versionsRes, logsQuery] = await Promise.all([
    supabase.from("habits").select("*"),
    supabase.from("schedule_versions").select("*"),
    (() => {
      let q = supabase.from("logs").select("*");
      if (since) q = q.gte("date", since);
      return q;
    })(),
  ]);

  if (habitsRes.error || versionsRes.error || logsQuery.error) {
    return NextResponse.json({ error: "Failed to load data" }, { status: 500 });
  }

  return NextResponse.json({
    habits: habitsRes.data.map(mapHabit),
    versions: versionsRes.data.map(mapScheduleVersion),
    logs: logsQuery.data.map(mapLog),
  });
}
