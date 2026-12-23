"use client";

import { useSyncExternalStore } from "react";
import { formatDate, timeAgo } from "@/lib/format";
import { useLocale } from "./locale";

let now = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  timer ??= setInterval(() => {
    now = Date.now();
    listeners.forEach((notify) => notify());
  }, 15_000);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

export function RelativeTime({ date }: { date: string }) {
  const { locale } = useLocale();
  const current = useSyncExternalStore(subscribe, () => now, () => now);
  return (
    <time dateTime={date} title={formatDate(date, locale)}>
      {timeAgo(date, Math.max(current, 0), locale)}
    </time>
  );
}
