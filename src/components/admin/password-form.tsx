"use client";

import { type FormEvent, useState } from "react";
import { Modal, usePanel } from "./panel";

export function PasswordForm({ username, onClose }: { username: string; onClose: () => void }) {
  const { api, notify } = usePanel();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { current, next, repeat } = Object.fromEntries(new FormData(event.currentTarget));
    if (next !== repeat) {
      setError("The new passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/password", { method: "POST", body: { current, next } });
      notify("Password changed. Other devices were signed out.");
      onClose();
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }

  const field = (name: string, label: string, autoComplete: string, minLength?: number) => (
    <label className="block">
      <span className="label">{label}</span>
      <input
        className="field"
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={256}
        required
      />
    </label>
  );

  return (
    <Modal title="Change password" onClose={onClose} narrow>
      <form onSubmit={submit} className="grid gap-4">
        <input type="hidden" name="username" autoComplete="username" value={username} readOnly />
        {field("current", "Current password", "current-password")}
        {field("next", "New password (at least 12 characters)", "new-password", 12)}
        {field("repeat", "Repeat the new password", "new-password", 12)}
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-grass"
            checked={visible}
            onChange={() => setVisible(!visible)}
          />
          Show passwords
        </label>
        {error && (
          <p role="alert" className="text-redstone">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button className="btn" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-main" disabled={busy}>
            {busy ? "Saving…" : "Change password"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
