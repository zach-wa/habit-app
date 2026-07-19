"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { LogSyncStore } from "@/lib/sync/log-store";
import type { LogBackend } from "@/lib/sync/types";
import type { HabitLog } from "@/lib/types";

const FLUSH_RETRY_MS = 15_000;

export interface UseHabitSync {
  store: LogSyncStore;
  version: number; // bump this into your own render to force re-derivation of store.getEntry(...) reads
}

// Owns one LogSyncStore instance for the component tree's lifetime, wires
// it to `backend`, and keeps retrying a flush on an interval so an offline
// tap eventually lands once connectivity returns (brief §2: "reconciling
// on reconnect"). A lazy useState initializer (not useRef) holds the
// store — this repo's lint config forbids reading a ref's .current during
// render, and useSyncExternalStore's snapshot is the version counter
// (a primitive), not the store/entries themselves, for the same reason.
export function useHabitSync(backend: LogBackend, habitIds: string[], sinceDate: string, initialLogs: HabitLog[]): UseHabitSync {
  const [store] = useState(() => {
    const s = new LogSyncStore();
    s.hydrate(initialLogs);
    return s;
  });

  const subscribe = useCallback((onChange: () => void) => store.subscribe(onChange), [store]);
  const version = useSyncExternalStore(subscribe, () => store.getVersion(), () => store.getVersion());

  useEffect(() => {
    let cancelled = false;
    const flush = () => {
      if (cancelled) return;
      store.flushPending(backend).catch(() => {});
    };
    flush();
    const interval = setInterval(flush, FLUSH_RETRY_MS);

    const onOnline = () => flush();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        flush();
        store.pullRemote(backend, habitIds, sinceDate).catch(() => {});
      }
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, backend]);

  return { store, version };
}
