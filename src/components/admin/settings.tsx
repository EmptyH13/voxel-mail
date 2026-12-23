"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import type { AdminDto } from "@/lib/dto";
import { formatDate } from "@/lib/format";
import { Modal, Status, useApi, usePanel } from "./panel";

export function Settings() {
  const { owner } = usePanel();
  const [changes, setChanges] = useState(0);
  return (
    <div className="grid grid-cols-1 gap-8">
      <h1 className="text-3xl">Settings</h1>
      <TwoStep onChange={() => setChanges((count) => count + 1)} />
      {owner && <Admins key={changes} />}
    </div>
  );
}

const formValues = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
};

function PasswordDialog(props: {
  title: string;
  action: string;
  danger?: boolean;
  children?: ReactNode;
  onClose: () => void;
  onSubmit: (values: Record<string, string>) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    const values = formValues(event);
    setBusy(true);
    setError("");
    try {
      await props.onSubmit(values);
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title={props.title} onClose={props.onClose} narrow>
      <form onSubmit={submit} className="grid gap-4">
        {props.children}
        <label className="block">
          <span className="label">Your current password</span>
          <input
            className="field"
            name="current"
            type="password"
            autoComplete="current-password"
            maxLength={256}
            required
          />
        </label>
        {error && (
          <p role="alert" className="text-redstone">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button className="btn" type="button" onClick={props.onClose}>
            Cancel
          </button>
          <button className={`btn ${props.danger ? "btn-danger" : "btn-main"}`} disabled={busy}>
            {props.action}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function TwoStep({ onChange }: { onChange: () => void }) {
  const { api, notify } = usePanel();
  const { data, error, reload } = useApi<{ enabledAt: string | null }>("/two-step");
  const [dialog, setDialog] = useState<"start" | "disable" | null>(null);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [codeError, setCodeError] = useState("");

  async function enable(event: FormEvent<HTMLFormElement>) {
    const { code } = formValues(event);
    setCodeError("");
    try {
      await api("/two-step", { method: "POST", body: { action: "enable", code } });
      setSetup(null);
      notify("Two-step sign-in is on. Other devices were signed out.");
      reload();
      onChange();
    } catch (reason) {
      setCodeError((reason as Error).message);
    }
  }

  return (
    <section>
      <h2 className="mb-3 text-2xl">Two-step sign-in</h2>
      {!data ? (
        <Status error={error} />
      ) : (
        <div className="slab flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-semibold">
              {data.enabledAt ? `On since ${formatDate(data.enabledAt)}` : "Off"}
            </p>
            <p className="text-muted">
              Asks for a code from your phone, only when you sign in on a new device.
            </p>
          </div>
          {data.enabledAt ? (
            <button className="btn text-redstone" type="button" onClick={() => setDialog("disable")}>
              Turn off
            </button>
          ) : (
            <button className="btn btn-main" type="button" onClick={() => setDialog("start")}>
              Turn on
            </button>
          )}
        </div>
      )}

      {dialog === "start" && (
        <PasswordDialog
          title="Turn on two-step sign-in"
          action="Continue"
          onClose={() => setDialog(null)}
          onSubmit={async ({ current }) => {
            setSetup(
              await api("/two-step", { method: "POST", body: { action: "start", current } }),
            );
            setDialog(null);
          }}
        />
      )}
      {dialog === "disable" && (
        <PasswordDialog
          title="Turn off two-step sign-in"
          action="Turn off"
          danger
          onClose={() => setDialog(null)}
          onSubmit={async ({ current }) => {
            await api("/two-step", { method: "POST", body: { action: "disable", current } });
            setDialog(null);
            notify("Two-step sign-in is off.");
            reload();
            onChange();
          }}
        />
      )}
      {setup && (
        <Modal title="Scan this code" onClose={() => setSetup(null)} narrow>
          <form onSubmit={enable} className="grid gap-4">
            <p className="text-muted">
              Use an authenticator app, such as Google Authenticator or Microsoft Authenticator.
            </p>
            <img src={setup.qr} alt="QR code for the authenticator app" className="mx-auto size-60" />
            <p className="text-sm text-muted">
              Or type this key by hand:
              <span className="mt-1 block font-mono break-all text-text select-all">
                {setup.secret}
              </span>
            </p>
            <label className="block">
              <span className="label">6-digit code from the app</span>
              <input
                className="field font-mono text-xl"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                required
              />
            </label>
            {codeError && (
              <p role="alert" className="text-redstone">
                {codeError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <button className="btn" type="button" onClick={() => setSetup(null)}>
                Cancel
              </button>
              <button className="btn btn-main">Turn on</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

function Admins() {
  const { api, notify } = usePanel();
  const { data, error, reload } = useApi<{ items: AdminDto[] }>("/admins");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<AdminDto | null>(null);

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl">Admins</h2>
        <button className="btn btn-main" type="button" onClick={() => setAdding(true)}>
          Add admin
        </button>
      </div>
      {!data ? (
        <Status error={error} />
      ) : (
        <ul className="grid gap-3">
          {data.items.map((admin) => (
            <li key={admin.id} className="slab flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-semibold break-all">{admin.username}</p>
                <p className="text-sm text-muted">
                  {admin.mailboxes === 1 ? "1 address" : `${admin.mailboxes} addresses`} · two-step{" "}
                  {admin.twoStep ? "on" : "off"}
                </p>
              </div>
              {admin.owner ? (
                <span className="text-sm text-muted">Owner</span>
              ) : (
                <button
                  className="btn text-redstone"
                  type="button"
                  onClick={() => setRemoving(admin)}
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding && (
        <PasswordDialog
          title="Add admin"
          action="Add admin"
          onClose={() => setAdding(false)}
          onSubmit={async (values) => {
            await api("/admins", { method: "POST", body: values });
            setAdding(false);
            notify(`${values.username} can sign in now.`);
            reload();
          }}
        >
          <p className="text-muted">
            They only see their own addresses, messages and accounts, and can change their password
            later.
          </p>
          <label className="block">
            <span className="label">New username</span>
            <input
              className="field"
              name="username"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              pattern="[A-Za-z0-9._\-]{3,64}"
              title="3 to 64 letters, numbers, dots or dashes"
              required
            />
          </label>
          <label className="block">
            <span className="label">Password for them (at least 12 characters)</span>
            <input
              className="field"
              name="password"
              type="text"
              autoComplete="off"
              spellCheck={false}
              minLength={12}
              maxLength={256}
              required
            />
          </label>
        </PasswordDialog>
      )}
      {removing && (
        <PasswordDialog
          title={`Delete ${removing.username}`}
          action="Delete admin"
          danger
          onClose={() => setRemoving(null)}
          onSubmit={async ({ current }) => {
            await api(`/admins/${removing.id}`, { method: "DELETE", body: { current } });
            setRemoving(null);
            notify("Admin deleted.");
            reload();
          }}
        >
          <p className="text-muted">
            Their addresses, messages, attachments and accounts will be deleted too. This cannot be
            undone.
          </p>
        </PasswordDialog>
      )}
    </section>
  );
}
