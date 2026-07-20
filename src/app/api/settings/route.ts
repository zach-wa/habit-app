import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorized } from "@/lib/auth/check-token";
import { mapSettings } from "@/lib/supabase/mappers";

const VALID_MODES = ["hidden", "current", "all"];

// The count-text three-way choice (brief §10) — the only mutable setting.
export async function PATCH(request: Request) {
  const token = request.headers.get("x-app-token");
  if (!isAuthorized(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const countTextMode = (body as Record<string, unknown> | null)?.countTextMode;
  if (typeof countTextMode !== "string" || !VALID_MODES.includes(countTextMode)) {
    return NextResponse.json({ error: "Invalid countTextMode" }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase.from("settings").update({ count_text_mode: countTextMode }).eq("id", true).select().single();
  if (error || !data) {
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }

  return NextResponse.json({ settings: mapSettings(data) });
}
