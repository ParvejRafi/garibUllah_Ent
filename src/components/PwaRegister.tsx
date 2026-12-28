"use client";

import { useEffect } from "react";

/** Registers the service worker (needed for "install on home screen"). Only on https or localhost. */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* the app works the same without it */
    });
  }, []);
  return null;
}
