// In-memory LogBackend implementing the same last-write-wins-by-updatedAt
// contract the real Postgres upsert (the /api/logs route) is required to
// honor. Two uses: the sync engine's test suite (so tests exercise real
// reconciliation semantics, not just call plumbing), and as a local-only
// stand-in in the browser before real Supabase credentials are wired up.

import type { HabitLog } from "@/lib/types";
import type { LogBackend, LogWrite } from "@/lib/sync/types";

export class InMemoryLogBackend implements LogBackend {
  private rows = new Map<string, HabitLog>();
  public upsertCalls = 0;
  public fetchCalls = 0;
  public failNextUpserts = 0;
  private latencyMs: number;

  constructor(options: { latencyMs?: number } = {}) {
    this.latencyMs = options.latencyMs ?? 0;
  }

  private key(habitId: string, date: string): string {
    return `${habitId}:${date}`;
  }

  // Setup helper — seed a row as if it already existed on "the server"
  // (e.g. simulating something the Siri endpoint wrote).
  seed(log: HabitLog): void {
    this.rows.set(this.key(log.habitId, log.date), log);
  }

  private async delay(): Promise<void> {
    if (this.latencyMs > 0) await new Promise((r) => setTimeout(r, this.latencyMs));
  }

  async upsertLog(write: LogWrite): Promise<HabitLog> {
    await this.delay();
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
    await this.delay();
    this.fetchCalls++;
    return [...this.rows.values()].filter((r) => habitIds.includes(r.habitId) && r.date >= sinceDate);
  }
}
