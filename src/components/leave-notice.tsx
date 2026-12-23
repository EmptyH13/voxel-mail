"use client";

import { useSyncExternalStore } from "react";
import { safeExternalUrl } from "@/lib/mail-html";
import { useLocale } from "./locale";

const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

export function LeaveNotice() {
  const { t } = useLocale();
  // The destination travels in the hash so it never reaches the server or its logs.
  const hash = useSyncExternalStore(subscribe, () => location.hash.slice(1), () => null);
  if (hash === null) return null;

  let url: URL | null = null;
  try {
    url = safeExternalUrl(decodeURIComponent(hash));
  } catch {
    url = null;
  }

  return (
    <div className="slab w-full max-w-lg p-6">
      {url ? (
        <>
          <h1 className="text-2xl">{t.leaving}</h1>
          <p className="mt-3 text-muted">{t.linkGoesTo}</p>
          <p className="mt-2 text-lg font-semibold break-all">{url.host}</p>
          <p className="mt-1 max-h-32 overflow-y-auto text-sm break-all text-muted">{url.href}</p>
          <p className="mt-4">{t.leaveAdvice}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <a className="btn btn-main" href={url.href} rel="noopener noreferrer">
              {t.openLink}
            </a>
            <button className="btn" type="button" onClick={() => window.close()}>
              {t.closeTab}
            </button>
          </div>
        </>
      ) : (
        <>
          <h1 className="text-2xl">{t.invalidLink}</h1>
          <p className="mt-3 text-muted">{t.invalidLinkHelp}</p>
        </>
      )}
    </div>
  );
}
