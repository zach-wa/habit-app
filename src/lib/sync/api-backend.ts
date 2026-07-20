// The real LogBackend, implementing the same contract
// src/lib/sync/in-memory-backend.ts does (last-write-wins by updatedAt) —
// against this app's own /api/logs + /api/habits routes, never Supabase
// directly from the client (brief §2).

import type { LogBackend, LogWrite } from "@/lib/sync/types";
import type { Habit, HabitLog, ScheduleVersion } from "@/lib/types";

export class ApiLogBackend implements LogBackend {
  constructor(private token: string) {}

  async upsertLog(write: LogWrite): Promise<HabitLog> {
    const res = await fetch("/api/logs", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-app-token": this.token },
      body: JSON.stringify(write),
    });
    if (!res.ok) throw new Error(`upsertLog failed: ${res.status}`);
    return res.json();
  }

  async fetchLogs(habitIds: string[], sinceDate: string): Promise<HabitLog[]> {
    const res = await fetch(`/api/habits?since=${encodeURIComponent(sinceDate)}`, {
      headers: { "x-app-token": this.token },
    });
    if (!res.ok) throw new Error(`fetchLogs failed: ${res.status}`);
    const data = (await res.json()) as { logs: HabitLog[] };
    return data.logs.filter((l) => habitIds.includes(l.habitId));
  }
}

export interface HabitsSnapshot {
  habits: Habit[];
  versions: ScheduleVersion[];
  logs: HabitLog[];
}

// Full snapshot for the initial page load — every habit currently exists
// on the server since habit CRUD (task 7) always goes through the same
// admin-backed server routes, unlike logs which need to be optimistic.
export async function fetchHabitsSnapshot(token: string): Promise<HabitsSnapshot> {
  const res = await fetch("/api/habits", { headers: { "x-app-token": token } });
  if (!res.ok) throw new Error(`fetchHabitsSnapshot failed: ${res.status}`);
  return res.json();
}
