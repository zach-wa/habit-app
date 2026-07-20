"use client";

// A minimal gate screen on first load (brief §2). Deliberately only this
// much for now — the rest of the PWA shell (manifest, service worker,
// offline caching, install icon) is task 9; this piece got pulled forward
// because the sync layer has nothing to authorize its requests with
// otherwise. Verifies the entered token against the real API (not just
// "non-empty") before storing it, so a typo fails immediately instead of
// surfacing as a confusing 401 on the first real request later.

import { useState } from "react";
import { getStoredToken, setStoredToken } from "@/lib/auth/client-token";
import { fetchHabitsSnapshot } from "@/lib/sync/api-backend";
import styles from "./token-gate.module.css";

export function TokenGate({ children }: { children: (token: string) => React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  if (token) return <>{children(token)}</>;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const candidate = input.trim();
    if (!candidate) return;
    setChecking(true);
    setError(null);
    try {
      await fetchHabitsSnapshot(candidate);
      setStoredToken(candidate);
      setToken(candidate);
    } catch {
      setError("That didn't work — check the token and try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.form} onSubmit={handleSubmit}>
        <p className={styles.label}>Enter your token</p>
        <input
          className={styles.input}
          type="password"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Token"
          autoFocus
        />
        <button className={styles.submit} type="submit" disabled={checking || !input.trim()}>
          {checking ? "Checking…" : "Continue"}
        </button>
        {error && <p className={styles.error}>{error}</p>}
      </form>
    </div>
  );
}
