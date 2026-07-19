import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

// Single-user app: every DB access goes through this service-role client on
// the server. RLS is enabled with no policies as a backstop, but this key
// bypasses it entirely by design — never import this file from client code.
export function createAdminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set");
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false },
  });
}
