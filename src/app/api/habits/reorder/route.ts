import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAuthorized } from "@/lib/auth/check-token";

// Persists a manual drag-reorder of habit rows (brief §3: "sort_order
// (manual, drag-reorder)"). Body is the full ordered list of visible
// habit ids; each gets sort_order = its index. Not wrapped in a
// transaction — same accepted non-transactional-multi-row-write tradeoff
// this app's other multi-row writes make; a habit list is short (a
// handful of rows) and reordering isn't happening concurrently from two
// places for one user, so a partial failure here is a low-stakes,
// low-likelihood edge case, not worth an RPC for.
export async function PATCH(request: Request) {
  const token = request.headers.get("x-app-token");
  if (!isAuthorized(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const ids = body && typeof body === "object" ? (body as Record<string, unknown>).ids : null;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
    return NextResponse.json({ error: "Invalid ids" }, { status: 400 });
  }

  const supabase = createAdminClient();
  const results = await Promise.all(
    (ids as string[]).map((id, index) => supabase.from("habits").update({ sort_order: index }).eq("id", id)),
  );
  if (results.some((r) => r.error)) {
    return NextResponse.json({ error: "Failed to reorder habits" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
