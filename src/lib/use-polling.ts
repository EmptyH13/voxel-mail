"use client";

import { useEffect, useRef } from "react";

const TICK_MS = 10_000;
const SLOW_MS = 30_000;
const FAST_PERIOD_MS = 5 * 60_000;
const IDLE_MS = 10 * 60_000;
const ACTIVITY = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;

// Fast while someone is likely waiting for mail, slower later, and stopped while nobody is there.
export function usePolling(
  refresh: () => unknown,
  fastMs: number | null,
  whileHidden = false,
) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });

  useEffect(() => {
    if (!fastMs) return;
    let fastSince = Date.now();
    let lastActive = fastSince;
    let lastRun = fastSince;

    const run = () => {
      lastRun = Date.now();
      void latest.current();
    };
    const timer = setInterval(() => {
      const now = Date.now();
      const hidden = document.visibilityState !== "visible";
      if ((hidden && !whileHidden) || now - lastActive > IDLE_MS) return;
      const wait = !hidden && now - fastSince < FAST_PERIOD_MS ? fastMs : Math.max(fastMs, SLOW_MS);
      if (now - lastRun >= wait - 500) run();
    }, TICK_MS);
    const wake = () => {
      const now = Date.now();
      if (document.visibilityState !== "visible") return;
      const wasIdle = now - lastActive > IDLE_MS;
      lastActive = now;
      if (!wasIdle) return;
      fastSince = now;
      run();
    };
    const show = () => {
      if (document.visibilityState !== "visible") return;
      lastActive = fastSince = Date.now();
      if (lastActive - lastRun >= fastMs) run();
    };

    ACTIVITY.forEach((name) => window.addEventListener(name, wake, { passive: true }));
    document.addEventListener("visibilitychange", show);
    return () => {
      clearInterval(timer);
      ACTIVITY.forEach((name) => window.removeEventListener(name, wake));
      document.removeEventListener("visibilitychange", show);
    };
  }, [fastMs, whileHidden]);
}
