// Offline persistence (brief §2: "the app must be fully usable offline for
// logging"). Two things need to survive a reload while offline: the last-
// known data snapshot (so the app has something to render at all when the
// initial fetch fails) and any pending log writes still queued in the sync
// store (so a tap made offline isn't lost if the page reloads before
// reconnecting). Plain localStorage — small JSON, no offline-store
// semantics needed beyond "persist across reloads."

import type { LocalLogEntry } from "@/lib/sync/log-store";
import type { HabitsSnapshot } from "@/lib/sync/api-backend";

const SNAPSHOT_KEY = "weeks:snapshot-cache";
const PENDING_KEY = "weeks:pending-writes";

export function saveSnapshotCache(snapshot: HabitsSnapshot): void {
  try {
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // localStorage can throw (quota, private browsing) — losing the cache
    // just means a future offline load falls through to the error state,
    // not a crash.
  }
}

export function loadSnapshotCache(): HabitsSnapshot | null {
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as HabitsSnapshot) : null;
  } catch {
    return null;
  }
}

export function savePendingWrites(entries: LocalLogEntry[]): void {
  try {
    if (entries.length === 0) {
      window.localStorage.removeItem(PENDING_KEY);
    } else {
      window.localStorage.setItem(PENDING_KEY, JSON.stringify(entries));
    }
  } catch {
    // best-effort — see saveSnapshotCache
  }
}

export function loadPendingWrites(): LocalLogEntry[] {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as LocalLogEntry[]) : [];
  } catch {
    return [];
  }
}

export function clearPendingWrites(): void {
  try {
    window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // best-effort
  }
}
