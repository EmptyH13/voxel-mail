"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "./locale";

interface TurnstileApi {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      theme: "dark";
      callback: (token: string) => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error()));
    script.onerror = () => reject(new Error());
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function Turnstile(props: {
  siteKey: string;
  label: string;
  onToken: (token: string) => void;
}) {
  const { siteKey, onToken } = props;
  const { t } = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let id: string | undefined;
    let api: TurnstileApi | undefined;
    let cancelled = false;
    loadTurnstile()
      .then((loaded) => {
        if (cancelled || !container.current) return;
        api = loaded;
        id = api.render(container.current, {
          sitekey: siteKey,
          theme: "dark",
          callback: onToken,
          "error-callback": () => setFailed(true),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (id) api?.remove(id);
    };
  }, [siteKey, onToken]);

  return (
    <div className="mt-3">
      <p className="mb-2 text-sm">{props.label}</p>
      <div ref={container} />
      {failed && (
        <p role="alert" className="text-sm text-redstone">
          {t.checkFailed}
        </p>
      )}
    </div>
  );
}
