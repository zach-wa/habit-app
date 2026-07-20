"use client";

// Settings (brief §10): "Minimal screen... the count-text three-way
// choice, the archived-habits list with unarchive, and the API token
// display for setting up the Siri Shortcut. Nothing else."

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { TokenGate } from "@/components/token-gate/TokenGate";
import { fetchHabitsSnapshot, updateCountTextMode, type HabitsSnapshot } from "@/lib/sync/api-backend";
import { updateHabit } from "@/lib/sync/habit-api";
import type { CountTextMode } from "@/lib/types";
import styles from "./settings.module.css";

const noopSubscribe = () => () => {};
function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export default function SettingsPage() {
  const isClient = useIsClient();
  if (!isClient) return null;
  return <TokenGate>{(token) => <AuthedSettings token={token} />}</TokenGate>;
}

const MODE_OPTIONS: { value: CountTextMode; label: string }[] = [
  { value: "hidden", label: "Hidden" },
  { value: "current", label: "Current period" },
  { value: "all", label: "All periods" },
];

function AuthedSettings({ token }: { token: string }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<HabitsSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingMode, setSavingMode] = useState(false);
  const [unarchivingId, setUnarchivingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    fetchHabitsSnapshot(token).then(
      (data) => setSnapshot(data),
      () => setLoadError("Couldn't load settings. Check your connection and reload."),
    );
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError) {
    return <div style={{ maxWidth: 390, margin: "0 auto", padding: "40px 16px", color: "var(--dim-t)", fontSize: 13 }}>{loadError}</div>;
  }
  if (!snapshot) return null;

  const archivedHabits = snapshot.habits.filter((h) => h.archivedAt !== null).sort((a, b) => a.name.localeCompare(b.name));

  async function handleModeChange(mode: CountTextMode) {
    if (!snapshot || mode === snapshot.settings.countTextMode) return;
    setSavingMode(true);
    setSnapshot({ ...snapshot, settings: { countTextMode: mode } }); // optimistic — this screen has no other writer to race with
    try {
      await updateCountTextMode(token, mode);
    } catch {
      load(); // revert to the real server state on failure
    } finally {
      setSavingMode(false);
    }
  }

  async function handleUnarchive(habitId: string) {
    setUnarchivingId(habitId);
    try {
      await updateHabit(token, habitId, { archived: false });
      load();
    } finally {
      setUnarchivingId(null);
    }
  }

  function handleCopyToken() {
    navigator.clipboard?.writeText(token).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <div style={{ maxWidth: 390, margin: "0 auto", padding: "20px 16px 40px" }}>
      <div className={styles.nav}>
        <button className={styles.btn} onClick={() => router.push("/")} aria-label="Back">
          ‹
        </button>
        <div className={styles.title}>Settings</div>
      </div>

      <div className={styles.section}>
        <div className={styles.label}>Count text</div>
        <div className={styles.seg}>
          {MODE_OPTIONS.map((opt) => (
            <div
              key={opt.value}
              className={`${styles.segItem} ${snapshot.settings.countTextMode === opt.value ? styles.segItemOn : ""}`}
              onClick={() => !savingMode && handleModeChange(opt.value)}
            >
              {opt.label}
            </div>
          ))}
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.label}>Archived habits</div>
        {archivedHabits.length === 0 ? (
          <p className={styles.empty}>No archived habits.</p>
        ) : (
          <div>
            {archivedHabits.map((h) => (
              <div key={h.id} className={styles.archivedRow}>
                <span className={styles.archivedName}>{h.name}</span>
                <button className={styles.unarchiveBtn} disabled={unarchivingId === h.id} onClick={() => handleUnarchive(h.id)}>
                  Unarchive
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className={styles.section}>
        <div className={styles.label}>API token</div>
        <div className={styles.tokenField} onClick={handleCopyToken}>
          {copied ? "Copied" : token}
        </div>
        <p className={styles.tokenHint}>Tap to copy. Use this as the token field when setting up the Siri Shortcut — see the README for the request format.</p>
      </div>
    </div>
  );
}
