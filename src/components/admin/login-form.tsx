"use client";

import { type FormEvent, useCallback, useRef, useState } from "react";
import { Turnstile } from "@/components/turnstile";

export function LoginForm(props: { base: string; domain: string; siteKey: string }) {
  const { base, domain, siteKey } = props;
  const formRef = useRef<HTMLFormElement>(null);
  const token = useRef("");
  const waiting = useRef(false);
  const [check, setCheck] = useState(0);
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);

  const solve = useCallback((value: string) => {
    token.current = value;
    if (waiting.current) formRef.current?.requestSubmit();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const { username, password, code } = Object.fromEntries(new FormData(form));
    const body = { username, password, code, token: token.current || undefined };
    token.current = "";
    waiting.current = false;
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        window.location.assign(base);
        return;
      }
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (data?.error === "challenge") {
        waiting.current = true;
        setCheck((current) => current + 1);
      } else if (data?.error === "code") {
        setNeedsCode(true);
        setCheck((current) => (current ? current + 1 : 0));
      } else {
        setError(data?.error ?? "Could not sign in.");
        // Each check works once, so the next attempt needs a new one.
        setCheck((current) => (current ? current + 1 : 0));
        const field = form.querySelector<HTMLInputElement>(needsCode ? "[name=code]" : "[name=password]")!;
        field.value = "";
        field.focus();
      }
    } catch {
      setError("Can't reach the server.");
    }
    setBusy(false);
  }

  return (
    <form ref={formRef} onSubmit={submit} className="slab w-full p-6 shadow-2xl sm:p-8">
      <h1 className="text-center text-4xl">Welcome back</h1>
      <p className="mt-1 text-center text-muted">Mail control room of {domain}</p>
      <label className="mt-6 block">
        <span className="label">Username</span>
        <input
          className="field min-h-12"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
        />
      </label>
      <label className="mt-4 block" htmlFor="password">
        <span className="label">Password</span>
      </label>
      <div className="relative">
        <input
          id="password"
          className="field min-h-12 pr-18"
          name="password"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          required
        />
        <button
          type="button"
          className="absolute inset-y-0 right-0 px-4 text-sm font-semibold text-gold"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {needsCode && (
        <label className="mt-4 block">
          <span className="label">New device: 6-digit code from your authenticator app</span>
          <input
            className="field min-h-12 font-mono text-xl"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            required
            autoFocus
          />
        </label>
      )}
      {check > 0 && (
        <Turnstile
          key={check}
          siteKey={siteKey}
          label="Quick check before signing in:"
          onToken={solve}
        />
      )}
      {error && (
        <p role="alert" className="mt-4 text-redstone">
          {error}
        </p>
      )}
      <button className="btn btn-main mt-6 min-h-12 w-full text-base" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
