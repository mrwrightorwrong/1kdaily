"use client";

import { useEffect } from "react";

/** Offline shell only. No financial or session data is ever cached. */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Offline support is an enhancement: a failed registration never blocks the app.
    });
  }, []);

  return null;
}
