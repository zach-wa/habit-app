// Client-side calls for habit CRUD (brief §9's creation/edit sheet) —
// unlike logs, habit writes aren't optimistic/queued (no concurrent-edit
// scenario to reconcile), so these are plain request/response calls
// against /api/habits.

import type { Habit, ScheduleParams, ScheduleVersion } from "@/lib/types";

export interface CreateHabitInput {
  name: string;
  color: number;
  effectiveFrom: string;
  params: ScheduleParams;
  timesPerPeriod: number;
}

export async function createHabit(token: string, input: CreateHabitInput): Promise<{ habit: Habit; version: ScheduleVersion }> {
  const res = await fetch("/api/habits", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-app-token": token },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`createHabit failed: ${res.status}`);
  return res.json();
}

export interface UpdateHabitInput {
  name?: string;
  color?: number;
  archived?: boolean;
  schedule?: { params: ScheduleParams; timesPerPeriod: number };
  effectiveFrom?: string; // required when `schedule` is present
}

export async function updateHabit(token: string, habitId: string, input: UpdateHabitInput): Promise<{ habit: Habit; version: ScheduleVersion | null }> {
  const res = await fetch(`/api/habits/${habitId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-app-token": token },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`updateHabit failed: ${res.status}`);
  return res.json();
}

export async function deleteHabit(token: string, habitId: string): Promise<void> {
  const res = await fetch(`/api/habits/${habitId}`, {
    method: "DELETE",
    headers: { "x-app-token": token },
  });
  if (!res.ok) throw new Error(`deleteHabit failed: ${res.status}`);
}

// Drag-reorder (main view, press-and-drag a habit row). `orderedIds` is
// the full new visible order; the server sets sort_order to each id's index.
export async function reorderHabits(token: string, orderedIds: string[]): Promise<void> {
  const res = await fetch("/api/habits/reorder", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-app-token": token },
    body: JSON.stringify({ ids: orderedIds }),
  });
  if (!res.ok) throw new Error(`reorderHabits failed: ${res.status}`);
}
