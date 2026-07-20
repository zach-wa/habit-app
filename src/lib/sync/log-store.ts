// The client-side half of "optimistic local logging... sync to Supabase in
// the background, reconciling on reconnect" (brief §2). Framework-agnostic
// (no React) so it's independently testable and reusable from a hook later.
//
// Model: each (habitId, date) has a local entry that's either `pending`
// (an unconfirmed local write, applied optimistically) or settled (last
// known to match the backend). `seq` is a monotonic per-key counter that
// guards a slow in-flight request from clobbering a newer local write that
// landed while it was still in the air — same shape of problem, same fix,
// as any optimistic-UI system: never let a stale response win.

import type { HabitLog } from "@/lib/types";
import type { LogBackend, LogWrite } from "@/lib/sync/types";

export interface LocalLogEntry {
  habitId: string;
  date: string;
  count: number;
  isSkip: boolean;
  updatedAt: string;
  pending: boolean;
  seq: number;
}

type Listener = () => void;

function key(habitId: string, date: string): string {
  return `${habitId}:${date}`;
}

export class LogSyncStore {
  private entries = new Map<string, LocalLogEntry>();
  private listeners = new Set<Listener>();
  private version = 0;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // A primitive counter, not the entries themselves — useSyncExternalStore
  // needs a snapshot that's cheap to compare, and a fresh array/object on
  // every call (getAll() would be) breaks its referential-stability
  // contract. Consumers re-derive whatever they need from getEntry/getAll
  // once this changes.
  getVersion(): number {
    return this.version;
  }

  private notify() {
    this.version++;
    for (const l of this.listeners) l();
  }

  getEntry(habitId: string, date: string): LocalLogEntry | undefined {
    return this.entries.get(key(habitId, date));
  }

  getAll(): LocalLogEntry[] {
    return [...this.entries.values()];
  }

  hasPending(): boolean {
    return [...this.entries.values()].some((e) => e.pending);
  }

  // For persisting queued-but-unsent writes across a reload (brief §2:
  // "the app must be fully usable offline for logging" — a pending write
  // sitting only in memory wouldn't survive the user reloading the page
  // while still offline). Only pending entries are exported; settled ones
  // are already recoverable from the next hydrate().
  exportPending(): LocalLogEntry[] {
    return [...this.entries.values()].filter((e) => e.pending);
  }

  // Restores previously-exported pending entries on startup, before the
  // first hydrate() — seq starts fresh per entry (0 is fine; it only needs
  // to be unique going forward within this store instance, not to match
  // whatever it was before the reload).
  importPending(entries: LocalLogEntry[]): void {
    for (const entry of entries) {
      this.entries.set(key(entry.habitId, entry.date), { ...entry, pending: true });
    }
    if (entries.length > 0) this.notify();
  }

  // Seeds/refreshes local state from a server snapshot, e.g. on initial
  // load. Never overwrites an entry with a local write still in flight —
  // same rule pullRemote uses, since hydrate is really just "a pull with
  // no pre-existing local state to worry about" in the common case.
  hydrate(logs: HabitLog[]) {
    for (const log of logs) {
      this.mergeRemote(log);
    }
    this.notify();
  }

  private mergeRemote(log: HabitLog) {
    const k = key(log.habitId, log.date);
    const existing = this.entries.get(k);
    if (existing?.pending) return; // an in-flight/queued local write takes precedence
    if (existing && existing.updatedAt >= log.updatedAt) return; // we already have this or newer
    this.entries.set(k, {
      habitId: log.habitId,
      date: log.date,
      count: log.count,
      isSkip: log.isSkip,
      updatedAt: log.updatedAt,
      pending: false,
      seq: existing?.seq ?? 0,
    });
  }

  // Applies an explicit count optimistically (the tap-to-cycle interaction
  // computes the next count and calls this — cycling logic itself lives in
  // src/lib/interaction/cycle.ts, not here). Setting a count clears any
  // skip, mirroring the "skip and a real count are mutually exclusive"
  // rule from the schema.
  setCount(habitId: string, date: string, count: number, now: string): void {
    this.applyLocal(habitId, date, { count, isSkip: false }, now);
  }

  setSkip(habitId: string, date: string, isSkip: boolean, now: string): void {
    this.applyLocal(habitId, date, { count: 0, isSkip }, now);
  }

  private applyLocal(habitId: string, date: string, patch: { count: number; isSkip: boolean }, now: string): void {
    const k = key(habitId, date);
    const existing = this.entries.get(k);
    const seq = (existing?.seq ?? 0) + 1;
    this.entries.set(k, { habitId, date, ...patch, updatedAt: now, pending: true, seq });
    this.notify();
  }

  // Pushes every pending entry through `backend`. A request that resolves
  // after a newer local write has already superseded it (seq mismatch) is
  // discarded on arrival — the newer write's own flush will handle it. A
  // rejected request (offline) leaves the entry pending for the next call,
  // since there's no separate error-UI in this app's design to hand a
  // failure off to; retry-until-it-lands is the correct offline-first
  // behavior here, not silently dropping the user's tap.
  async flushPending(backend: LogBackend): Promise<void> {
    const toFlush = [...this.entries.values()].filter((e) => e.pending);
    if (toFlush.length === 0) return;

    await Promise.allSettled(
      toFlush.map(async (entry) => {
        const write: LogWrite = { habitId: entry.habitId, date: entry.date, count: entry.count, isSkip: entry.isSkip, updatedAt: entry.updatedAt };
        const capturedSeq = entry.seq;
        try {
          const canonical = await backend.upsertLog(write);
          const k = key(entry.habitId, entry.date);
          const current = this.entries.get(k);
          if (!current || current.seq !== capturedSeq) return; // superseded while in flight
          this.entries.set(k, { habitId: canonical.habitId, date: canonical.date, count: canonical.count, isSkip: canonical.isSkip, updatedAt: canonical.updatedAt, pending: false, seq: capturedSeq });
        } catch {
          // leave pending; a later flushPending() call retries it
        }
      }),
    );
    this.notify();
  }

  // Pulls the backend's current state for `habitIds` and merges in
  // anything newer than what we have locally — this is how a completion
  // logged via the Siri endpoint while this client was closed/offline
  // shows up here without a real-time channel.
  async pullRemote(backend: LogBackend, habitIds: string[], sinceDate: string): Promise<void> {
    if (habitIds.length === 0) return;
    const logs = await backend.fetchLogs(habitIds, sinceDate);
    for (const log of logs) this.mergeRemote(log);
    this.notify();
  }
}
