// In-memory LogBackend for testing the sync engine without a real server.
// Implements the same last-write-wins-by-updatedAt contract the real
// Postgres upsert (task 8/API routes) is required to honor, so tests here
// actually exercise the reconciliation behavior, not just plumbing.

import type { HabitLog } from "@/lib/types";
import type { LogBackend, LogWrite } from "@/lib/sync/types";

export class FakeLogBackend implements LogBackend {
  private rows = new Map<string, HabitLog>();
  public upsertCalls = 0;
  public fetchCalls = 0;
  public failNextUpserts = 0;

  private key(habitId: string, date: string): string {
    return `${habitId}:${date}`;
  }

  // Test/setup helper — seed a row as if it already existed on "the server"
  // (e.g. simulating something the Siri endpoint wrote).
  seed(log: HabitLog): void {
    this.rows.set(this.key(log.habitId, log.date), log);
  }

  async upsertLog(write: LogWrite): Promise<HabitLog> {
    this.upsertCalls++;
    if (this.failNextUpserts > 0) {
      this.failNextUpserts--;
      throw new Error("simulated network failure");
    }
    const k = this.key(write.habitId, write.date);
    const existing = this.rows.get(k);
    if (existing && existing.updatedAt >= write.updatedAt) {
      return existing; // incoming write lost — return what's actually canonical
    }
    const row: HabitLog = { id: k, habitId: write.habitId, date: write.date, count: write.count, isSkip: write.isSkip, updatedAt: write.updatedAt };
    this.rows.set(k, row);
    return row;
  }

  async fetchLogs(habitIds: string[], sinceDate: string): Promise<HabitLog[]> {
    this.fetchCalls++;
    return [...this.rows.values()].filter((r) => habitIds.includes(r.habitId) && r.date >= sinceDate);
  }
}
