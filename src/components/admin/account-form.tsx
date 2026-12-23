"use client";

import { type FormEvent, useState } from "react";
import type { AccountDto, MailboxDto, Page, SecretField } from "@/lib/dto";
import { Modal, query, useApi, useDebounced, usePanel } from "./panel";

type Linked = Pick<MailboxDto, "id" | "address" | "visibility">;

export function AccountForm(props: {
  account: AccountDto | null;
  platforms: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { account } = props;
  const { api, notify } = usePanel();
  const [platform, setPlatform] = useState(account?.platform ?? "");
  const [mail, setMail] = useState(account?.mail ?? "");
  const [notes, setNotes] = useState(account?.notes ?? "");
  // undefined: unchanged. null: delete the stored value.
  const [secrets, setSecrets] = useState<Partial<Record<SecretField, string | null>>>({});
  const [linked, setLinked] = useState<Linked | null>(account?.mailbox ?? null);
  const [makePrivate, setMakePrivate] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(account ? `/accounts/${account.id}` : "/accounts", {
        method: account ? "PATCH" : "POST",
        body: {
          platform,
          mail,
          notes,
          ...secrets,
          mailboxId: linked?.id ?? null,
          makePrivate: linked?.visibility === "PUBLIC" && makePrivate,
        },
      });
      notify(account ? "Changes saved." : "Account saved.");
      props.onSaved();
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }

  const secretField = (field: SecretField, label: string, multiline = false) => (
    <SecretInput
      label={label}
      multiline={multiline}
      stored={account?.has[field] ?? false}
      value={secrets[field]}
      onChange={(value) => setSecrets((current) => ({ ...current, [field]: value }))}
    />
  );

  return (
    <Modal title={account ? "Edit account" : "New account"} onClose={props.onClose}>
      <form onSubmit={submit} autoComplete="off" className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">Platform or service</span>
            <input
              className="field"
              list="platforms"
              value={platform}
              onChange={(event) => setPlatform(event.target.value)}
              maxLength={80}
              required
              autoFocus
            />
            <datalist id="platforms">
              {props.platforms.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label>
            <span className="label">Mail</span>
            <input
              className="field"
              value={mail}
              onChange={(event) => setMail(event.target.value)}
              maxLength={320}
              required
            />
          </label>
          {secretField("password", "Password")}
          {secretField("securityMail", "Security mail")}
        </div>
        {secretField("keyRecovery", "Key recovery", true)}
        <label>
          <span className="label">Notes (stored unencrypted)</span>
          <textarea
            className="field"
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={5000}
          />
        </label>

        <MailboxPicker linked={linked} onChange={setLinked} />
        {linked?.visibility === "PUBLIC" && (
          <label className="flex items-start gap-3 border-2 border-gold p-3">
            <input
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 accent-grass"
              checked={makePrivate}
              onChange={(event) => setMakePrivate(event.target.checked)}
            />
            <span>
              Make {linked.address} private (recommended)
              <span className="block text-sm text-muted">
                Right now anyone can read the codes sent to that address.
              </span>
            </span>
          </label>
        )}

        {error && (
          <p role="alert" className="text-redstone">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button className="btn" type="button" onClick={props.onClose}>
            Cancel
          </button>
          <button className="btn btn-main" disabled={busy}>
            {account ? "Save changes" : "Save account"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SecretInput(props: {
  label: string;
  stored: boolean;
  multiline: boolean;
  value: string | null | undefined;
  onChange: (value: string | null | undefined) => void;
}) {
  const { stored, value } = props;
  const removed = stored && value === null;
  const shared = {
    className: "field font-mono",
    value: value ?? "",
    placeholder: removed ? "Will be deleted on save" : stored ? "Saved. Type to replace it" : "",
    disabled: removed,
    autoComplete: "off",
    spellCheck: false,
    onChange: (event: { target: { value: string } }) =>
      props.onChange(event.target.value || undefined),
  };
  return (
    <div>
      <label>
        <span className="label">{props.label}</span>
        {props.multiline ? (
          <textarea {...shared} rows={3} maxLength={5000} />
        ) : (
          <input {...shared} maxLength={320} />
        )}
      </label>
      {stored && (
        <button
          type="button"
          className="mt-1 text-sm text-muted underline"
          onClick={() => props.onChange(removed ? undefined : null)}
        >
          {removed ? "Keep" : "Delete"} {props.label}
        </button>
      )}
    </div>
  );
}

function MailboxPicker(props: { linked: Linked | null; onChange: (value: Linked | null) => void }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const { data, error } = useApi<Page<MailboxDto>>(`/mailboxes${query({ q })}`);

  if (props.linked) {
    return (
      <div>
        <p className="label">Linked address</p>
        <p className="flex items-center justify-between gap-3">
          <span className="min-w-0 break-all">{props.linked.address}</span>
          <button className="btn" type="button" onClick={() => props.onChange(null)}>
            Unlink
          </button>
        </p>
      </div>
    );
  }
  return (
    <div>
      <label>
        <span className="label">Link to an address (optional)</span>
        <input
          className="field"
          type="search"
          placeholder="Search by alias"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {error && <p className="mt-1 text-sm text-redstone">{error}</p>}
      {search && data && (
        <ul className="mt-2 grid max-h-40 gap-1 overflow-y-auto">
          {data.items.slice(0, 8).map((mailbox) => (
            <li key={mailbox.id}>
              <button
                type="button"
                className="btn w-full justify-start break-all"
                onClick={() => props.onChange(mailbox)}
              >
                {mailbox.address}
              </button>
            </li>
          ))}
          {!data.items.length && <li className="text-sm text-muted">That address does not exist.</li>}
        </ul>
      )}
    </div>
  );
}
