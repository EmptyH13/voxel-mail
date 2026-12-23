"use client";

import { useSyncExternalStore } from "react";
import { safeExternalUrl } from "@/lib/mail-html";

const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

export function LeaveNotice() {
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
          <h1 className="text-2xl">You are leaving this site</h1>
          <p className="mt-3 text-muted">The link in this email goes to:</p>
          <p className="mt-2 text-lg font-semibold break-all">{url.host}</p>
          <p className="mt-1 max-h-32 overflow-y-auto text-sm break-all text-muted">{url.href}</p>
          <p className="mt-4">Open it only if you expected this email and recognize the address.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <a className="btn btn-main" href={url.href} rel="noopener noreferrer">
              Open link
            </a>
            <button className="btn" type="button" onClick={() => window.close()}>
              Close tab
            </button>
          </div>
        </>
      ) : (
        <>
          <h1 className="text-2xl">Invalid link</h1>
          <p className="mt-3 text-muted">This link is incomplete or is not a web page.</p>
        </>
      )}
    </div>
  );
}
