"use client";

import { useEffect } from "react";

// Registers public/sw.js. A plain useEffect is the correct tool here
// (not the set-state-in-effect antipattern this repo's lint config
// otherwise steers away from) — this is genuinely "synchronize with an
// external system" (the browser's service worker registry), not deriving
// component state.
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Offline support degrades gracefully without a registered worker —
      // nothing else in the app depends on it being present.
    });
  }, []);

  return null;
}
