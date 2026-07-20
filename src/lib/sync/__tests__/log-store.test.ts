import { describe, expect, it, vi } from "vitest";
import { LogSyncStore } from "@/lib/sync/log-store";
import { InMemoryLogBackend } from "@/lib/sync/in-memory-backend";
import type { HabitLog } from "@/lib/types";

function log(overrides: Partial<HabitLog>): HabitLog {
  return { id: "l", habitId: "h1", date: "2026-07-16", count: 1, isSkip: false, updatedAt: "2026-07-16T10:00:00.000Z", ...overrides };
}

describe("LogSyncStore — optimistic local writes", () => {
  it("setCount applies immediately and marks the entry pending", () => {
    const store = new LogSyncStore();
    store.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z");
    const entry = store.getEntry("h1", "2026-07-16");
    expect(entry).toMatchObject({ count: 1, isSkip: false, pending: true });
  });

  it("setSkip zeroes the count and sets isSkip, also pending", () => {
    const store = new LogSyncStore();
    store.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z");
    store.setSkip("h1", "2026-07-16", true, "2026-07-16T10:00:01.000Z");
    const entry = store.getEntry("h1", "2026-07-16");
    expect(entry).toMatchObject({ count: 0, isSkip: true, pending: true });
  });

  it("notifies subscribers on every local write", () => {
    const store = new LogSyncStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("bumps the version counter on every mutation, for useSyncExternalStore consumers", () => {
    const store = new LogSyncStore();
    const v0 = store.getVersion();
    store.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z");
    expect(store.getVersion()).toBe(v0 + 1);
  });
});

describe("LogSyncStore — flushPending", () => {
  it("pushes pending entries to the backend and settles them with the canonical response", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();
    store.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z");

    await store.flushPending(backend);

    expect(backend.upsertCalls).toBe(1);
    const entry = store.getEntry("h1", "2026-07-16");
    expect(entry).toMatchObject({ count: 1, pending: false });
  });

  it("a slow in-flight request that resolves after a newer local write does not clobber it (seq guard)", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();

    // First write starts flushing but we hold its promise...
    store.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z");
    let resolveFirst!: () => void;
    const firstUpsert = new Promise<void>((r) => (resolveFirst = r));
    const originalUpsert = backend.upsertLog.bind(backend);
    let callCount = 0;
    backend.upsertLog = async (write) => {
      callCount++;
      if (callCount === 1) await firstUpsert;
      return originalUpsert(write);
    };

    const flushA = store.flushPending(backend);

    // ...while it's in flight, a newer local write supersedes it.
    store.setCount("h1", "2026-07-16", 2, "2026-07-16T10:00:05.000Z");
    resolveFirst();
    await flushA;

    // The stale response must not have overwritten the newer pending write.
    const afterFirstFlush = store.getEntry("h1", "2026-07-16");
    expect(afterFirstFlush).toMatchObject({ count: 2, pending: true });

    // The newer write's own flush settles it normally.
    await store.flushPending(backend);
    const final = store.getEntry("h1", "2026-07-16");
    expect(final).toMatchObject({ count: 2, pending: false });
  });

  it("a rejected upsert (offline) leaves the entry pending for a later retry", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();
    backend.failNextUpserts = 1;

    store.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z");
    await store.flushPending(backend);

    expect(store.getEntry("h1", "2026-07-16")).toMatchObject({ pending: true });

    // Reconnect: retry succeeds.
    await store.flushPending(backend);
    expect(store.getEntry("h1", "2026-07-16")).toMatchObject({ pending: false });
    expect(backend.upsertCalls).toBe(2);
  });

  it("does nothing when there is nothing pending", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();
    await store.flushPending(backend);
    expect(backend.upsertCalls).toBe(0);
  });
});

describe("LogSyncStore — pullRemote", () => {
  it("adopts a remote value newer than local when local isn't pending (a Siri-logged completion showing up)", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();
    store.hydrate([log({ date: "2026-07-16", count: 1, updatedAt: "2026-07-16T09:00:00.000Z" })]);

    backend.seed(log({ date: "2026-07-16", count: 2, updatedAt: "2026-07-16T11:00:00.000Z" }));
    await store.pullRemote(backend, ["h1"], "2026-07-01");

    expect(store.getEntry("h1", "2026-07-16")).toMatchObject({ count: 2, pending: false });
  });

  it("never overwrites a pending local entry with a pull — the in-flight/queued local write wins", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();
    store.setCount("h1", "2026-07-16", 5, "2026-07-16T12:00:00.000Z");

    backend.seed(log({ date: "2026-07-16", count: 99, updatedAt: "2026-07-16T13:00:00.000Z" }));
    await store.pullRemote(backend, ["h1"], "2026-07-01");

    expect(store.getEntry("h1", "2026-07-16")).toMatchObject({ count: 5, pending: true });
  });

  it("ignores a remote value that is not newer than what's already local", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();
    store.hydrate([log({ date: "2026-07-16", count: 3, updatedAt: "2026-07-16T12:00:00.000Z" })]);

    backend.seed(log({ date: "2026-07-16", count: 0, updatedAt: "2026-07-16T09:00:00.000Z" }));
    await store.pullRemote(backend, ["h1"], "2026-07-01");

    expect(store.getEntry("h1", "2026-07-16")).toMatchObject({ count: 3 });
  });

  it("does nothing for an empty habit list (no network call)", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();
    await store.pullRemote(backend, [], "2026-07-01");
    expect(backend.fetchCalls).toBe(0);
  });
});

describe("LogSyncStore — hydrate", () => {
  it("seeds multiple entries from an initial server snapshot", () => {
    const store = new LogSyncStore();
    store.hydrate([log({ habitId: "h1", date: "2026-07-15" }), log({ habitId: "h2", date: "2026-07-15" })]);
    expect(store.getAll()).toHaveLength(2);
  });
});

describe("LogSyncStore — exportPending / importPending", () => {
  it("exports only pending entries, not settled ones", async () => {
    const store = new LogSyncStore();
    const backend = new InMemoryLogBackend();
    store.setCount("h1", "2026-07-15", 1, "2026-07-15T10:00:00.000Z"); // will settle
    store.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z"); // stays pending
    await store.flushPending(backend);
    store.setCount("h1", "2026-07-16", 2, "2026-07-16T11:00:00.000Z"); // re-dirty after settling

    const exported = store.exportPending();
    expect(exported).toHaveLength(1);
    expect(exported[0]).toMatchObject({ date: "2026-07-16", count: 2, pending: true });
  });

  it("a fresh store restored from an export can flush those writes normally", async () => {
    const original = new LogSyncStore();
    original.setCount("h1", "2026-07-16", 3, "2026-07-16T10:00:00.000Z");
    const exported = original.exportPending();

    const restored = new LogSyncStore();
    restored.importPending(exported);
    expect(restored.getEntry("h1", "2026-07-16")).toMatchObject({ count: 3, pending: true });

    const backend = new InMemoryLogBackend();
    await restored.flushPending(backend);
    expect(restored.getEntry("h1", "2026-07-16")).toMatchObject({ pending: false });
    expect(backend.upsertCalls).toBe(1);
  });

  it("importing an empty list is a no-op that doesn't notify", () => {
    const store = new LogSyncStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.importPending([]);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("InMemoryLogBackend — last-write-wins contract", () => {
  it("keeps the later write regardless of arrival order", async () => {
    const backend = new InMemoryLogBackend();
    const older = await backend.upsertLog({ habitId: "h1", date: "2026-07-16", count: 1, isSkip: false, updatedAt: "2026-07-16T09:00:00.000Z" });
    expect(older.count).toBe(1);

    // A later-timestamped write arrives after: wins.
    const newer = await backend.upsertLog({ habitId: "h1", date: "2026-07-16", count: 2, isSkip: false, updatedAt: "2026-07-16T10:00:00.000Z" });
    expect(newer.count).toBe(2);

    // An earlier-timestamped write arrives last (e.g. a delayed retry): loses, returns the canonical (newer) row.
    const stale = await backend.upsertLog({ habitId: "h1", date: "2026-07-16", count: 99, isSkip: false, updatedAt: "2026-07-16T09:30:00.000Z" });
    expect(stale.count).toBe(2);
  });
});

describe("Two clients writing through a shared backend (simulated multi-device)", () => {
  it("both clients converge on the same last-write-wins result after a pull", async () => {
    const backend = new InMemoryLogBackend();
    const clientA = new LogSyncStore();
    const clientB = new LogSyncStore();

    clientA.setCount("h1", "2026-07-16", 1, "2026-07-16T10:00:00.000Z");
    clientB.setCount("h1", "2026-07-16", 2, "2026-07-16T10:05:00.000Z"); // B is "later"

    await clientA.flushPending(backend);
    await clientB.flushPending(backend);

    await clientA.pullRemote(backend, ["h1"], "2026-07-01");

    expect(clientA.getEntry("h1", "2026-07-16")).toMatchObject({ count: 2 });
    expect(clientB.getEntry("h1", "2026-07-16")).toMatchObject({ count: 2 });
  });
});
