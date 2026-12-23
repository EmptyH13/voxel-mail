"use client";

import { type FormEvent, useState } from "react";

export function LoginForm({ base }: { base: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
      form.querySelector<HTMLInputElement>("[name=code]")!.value = "";
    } catch {
      setError("Can't reach the server.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="slab w-full max-w-sm p-6">
      <h1 className="text-3xl">Sign in</h1>
      <label className="mt-5 block">
        <span className="label">Username</span>
        <input className="field" name="username" autoComplete="username" required autoFocus />
      </label>
      <label className="mt-4 block">
        <span className="label">Password</span>
        <input
          className="field"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <label className="mt-4 block">
        <span className="label">Code from your authenticator app</span>
        <input
          className="field"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
        />
      </label>
      {error && (
        <p role="alert" className="mt-4 text-redstone">
          {error}
        </p>
      )}
      <button className="btn btn-main mt-6 w-full" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
