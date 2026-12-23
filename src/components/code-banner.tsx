"use client";

import { useEffect, useState } from "react";
import { useLocale } from "./locale";

export function CodeBanner({ code }: { code: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      aria-label={t.codeFound}
      className="flex flex-wrap items-center justify-between gap-3 border-2 border-edge bg-night px-4 py-3"
    >
      <div>
        <p className="text-sm text-muted">{t.codeFound}</p>
        <p className="font-mono text-3xl font-semibold tracking-wider break-all text-gold select-all">
          {code}
        </p>
      </div>
      <button className="btn btn-main" type="button" onClick={copy}>
        <span aria-live="polite">{copied ? t.codeCopied : t.copyCode}</span>
      </button>
    </section>
  );
}
