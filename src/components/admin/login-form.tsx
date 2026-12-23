"use client";

import { type FormEvent, useState } from "react";

export function LoginForm({ base, domain }: { base: string; domain: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      if (response.ok) {
        window.location.assign(base);
        return;
      }
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error ?? "Could not sign in.");
      const password = form.querySelector<HTMLInputElement>("[name=password]")!;
      password.value = "";
      password.focus();
    } catch {
      setError("Can't reach the server.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="slab w-full p-6 shadow-2xl sm:p-8">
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
