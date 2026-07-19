// The persistence seam: everything the sync engine needs from "the
// server," with no assumption about how it actually gets there. The real
// implementation (src/lib/sync/api-backend.ts) calls this app's own
// /api/habits + /api/logs routes; tests use an in-memory fake
// (src/lib/sync/__tests__/fake-backend.ts). Neither the engine nor its
// tests know or care which one they're talking to.

import type { HabitLog } from "@/lib/types";

export interface LogWrite {
  habitId: string;
  date: string;
  count: number;
  isSkip: boolean;
  updatedAt: string; // ISO timestamp, client-assigned at the moment of the local write
}

export interface LogBackend {
  // Last-write-wins per (habitId, date): the backend must only apply this
  // write if `updatedAt` is newer than whatever it already has for that
  // key, and must always return the row that's now canonical (which may
  // be the pre-existing one, unchanged, if this write lost).
  upsertLog(write: LogWrite): Promise<HabitLog>;

  // A reconciliation snapshot — e.g. to pick up completions the Siri
  // endpoint wrote directly while this client was offline or elsewhere.
  fetchLogs(habitIds: string[], sinceDate: string): Promise<HabitLog[]>;
}
