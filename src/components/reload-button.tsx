"use client";

import { useState } from "react";

const MIN_FEEDBACK_MS = 500;

export function ReloadButton({ onReload, disabled }: { onReload: () => unknown; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);

  async function reload() {
    setBusy(true);
    await Promise.all([onReload(), new Promise((done) => setTimeout(done, MIN_FEEDBACK_MS))]);
    setBusy(false);
  }

  return (
    <button className="btn" type="button" disabled={busy || disabled} onClick={reload}>
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        className={`size-4 fill-none stroke-current stroke-2 ${busy ? "motion-safe:animate-spin" : ""}`}
      >
        <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 1.5v3.2h-3.2" />
      </svg>
      Reload
    </button>
  );
}
