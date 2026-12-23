"use client";

import { useState } from "react";
import { useCooldown } from "@/lib/use-cooldown";
import { useLocale } from "./locale";

const MIN_FEEDBACK_MS = 500;

export function ReloadButton(props: {
  onReload: () => unknown;
  disabled?: boolean;
  waitSeconds?: number;
}) {
  const { onReload, disabled, waitSeconds = 0 } = props;
  const { t } = useLocale();
  const { left, start } = useCooldown(waitSeconds);
  const [busy, setBusy] = useState(false);

  async function reload() {
    setBusy(true);
    start();
    await Promise.all([onReload(), new Promise((done) => setTimeout(done, MIN_FEEDBACK_MS))]);
    setBusy(false);
  }

  return (
    <button className="btn" type="button" disabled={busy || disabled || left > 0} onClick={reload}>
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        className={`size-4 fill-none stroke-current stroke-2 ${busy ? "motion-safe:animate-spin" : ""}`}
      >
        <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 1.5v3.2h-3.2" />
      </svg>
      {t.reload}
      {left > 0 && <span className="tabular-nums"> {left}s</span>}
    </button>
  );
}
