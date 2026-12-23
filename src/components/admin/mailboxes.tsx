"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { RelativeTime } from "@/components/relative-time";
import type { MailboxDto, Page, Visibility } from "@/lib/dto";
import { BlockedSenders } from "./blocked-senders";
import { BulkCreate } from "./bulk-create";
import { Pager, query, Status, useApi, useDebounced, usePanel } from "./panel";

function randomAlias(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const limit = 256 - (256 % alphabet.length);
  let alias = "";
  while (alias.length < 12) {
    const [byte = 255] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < limit) alias += alphabet[byte % alphabet.length];
  }
  return alias;
}

export function Mailboxes() {
  const { api, notify, confirm, base } = usePanel();
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("");
  const [active, setActive] = useState("");
  const [page, setPage] = useState(1);
  const [bulk, setBulk] = useState(false);
  const q = useDebounced(search);
  const { data, error, reload } = useApi<Page<MailboxDto>>(
    `/mailboxes${query({ q, visibility, active, page })}`,
  );

  async function run(action: () => Promise<unknown>, message: string) {
    try {
      await action();
      notify(message);
    } catch (reason) {
      notify((reason as Error).message, true);
    }
    reload();
  }

  const update = (mailbox: MailboxDto, body: Partial<MailboxDto>, message: string) =>
    run(() => api(`/mailboxes/${mailbox.id}`, { method: "PATCH", body }), message);

  async function remove(mailbox: MailboxDto) {
    const accepted = await confirm({
      title: `Delete ${mailbox.address}`,
      body: `Its messages (${mailbox.messages}) and all their attachments will be deleted too. This cannot be undone.`,
      action: "Delete address",
    });
    if (!accepted) return;
    await run(() => api(`/mailboxes/${mailbox.id}`, { method: "DELETE" }), "Address deleted.");
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Mail</h1>
        <button className="btn" type="button" onClick={() => setBulk(true)}>
          Create several
        </button>
      </div>
      {bulk && <BulkCreate onClose={() => setBulk(false)} onCreated={reload} />}
      <CreateForm onCreated={reload} />

      <section>
        <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <label>
            <span className="label">Search</span>
            <input
              className="field"
              type="search"
              value={search}
              placeholder="alias"
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            <span className="label">Visibility</span>
            <select
              className="field"
              value={visibility}
              onChange={(event) => {
                setVisibility(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="PUBLIC">Public</option>
              <option value="PRIVATE">Private</option>
            </select>
          </label>
          <label>
            <span className="label">Status</span>
            <select
              className="field"
              value={active}
              onChange={(event) => {
                setActive(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="true">Active</option>
              <option value="false">Disabled</option>
            </select>
          </label>
        </div>

        {!data?.items.length ? (
          <Status error={error} empty={data && "No addresses match."} />
        ) : (
          <ul className="grid gap-3">
            {data.items.map((mailbox) => (
              <li key={mailbox.id} className="slab flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-semibold break-all">{mailbox.address}</p>
                  <p className="text-sm text-muted">
                    {mailbox.messages.toLocaleString("en")}{" "}
                    {mailbox.messages === 1 ? "message" : "messages"} · created{" "}
                    <RelativeTime date={mailbox.createdAt} />
                    {mailbox.accounts > 0 && " · linked to an account"}
                  </p>
                </div>
                <Switch
                  label={mailbox.visibility === "PUBLIC" ? "Public" : "Private"}
                  name={`${mailbox.address} is public`}
                  on={mailbox.visibility === "PUBLIC"}
                  onToggle={() =>
                    mailbox.visibility === "PUBLIC"
                      ? update(mailbox, { visibility: "PRIVATE" }, "Now private.")
                      : update(mailbox, { visibility: "PUBLIC" }, "Now public.")
                  }
                />
                <Switch
                  label={mailbox.active ? "Active" : "Disabled"}
                  name={`${mailbox.address} receives mail`}
                  on={mailbox.active}
                  onToggle={() =>
                    update(
                      mailbox,
                      { active: !mailbox.active },
                      mailbox.active ? "No longer receives mail." : "Receiving mail again.",
                    )
                  }
                />
                <Link className="btn" href={`${base}/mail/${mailbox.id}`} prefetch={false}>
                  Open inbox
                </Link>
                <button className="btn text-redstone" type="button" onClick={() => remove(mailbox)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
        {data && (
          <Pager page={page} total={data.total} pageSize={data.pageSize} onChange={setPage} />
        )}
      </section>
      <BlockedSenders />
    </div>
  );
}

function Switch(props: { label: string; name: string; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      aria-label={props.name}
      onClick={props.onToggle}
      className="flex min-h-10 w-36 items-center gap-2 text-sm"
    >
      <span
        className={`flex h-6 w-11 border-2 border-edge p-0.5 ${props.on ? "justify-end bg-grass" : "bg-night"}`}
      >
        <span className="h-full w-4 bg-text" />
      </span>
      {props.label}
    </button>
  );
}

function CreateForm({ onCreated }: { onCreated: () => void }) {
  const { api, notify, domain } = usePanel();
  const [alias, setAlias] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("PUBLIC");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const { address } = await api<{ address: string }>("/mailboxes", {
        method: "POST",
        body: { alias, visibility },
      });
      notify(`${address} can now receive mail.`);
      setAlias("");
      onCreated();
    } catch (error) {
      notify((error as Error).message, true);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="slab grid gap-3 p-4 md:grid-cols-[1fr_auto_auto_auto] md:items-end">
      <label className="min-w-0">
        <span className="label">New address</span>
        <span className="flex items-center gap-2">
          <input
            className="field min-w-0"
            value={alias}
            onChange={(event) => setAlias(event.target.value.toLowerCase())}
            placeholder="alias"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            pattern="[a-z0-9]([a-z0-9._+\-]*[a-z0-9])?"
            title="Unaccented letters, numbers, dot, dash, underscore and +"
            required
          />
          <span className="shrink-0 text-muted">@{domain}</span>
        </span>
      </label>
      <button className="btn" type="button" onClick={() => setAlias(randomAlias())}>
        Random
      </button>
      <label>
        <span className="label">Visibility</span>
        <select
          className="field"
          value={visibility}
          onChange={(event) => setVisibility(event.target.value as Visibility)}
        >
          <option value="PUBLIC">Public</option>
          <option value="PRIVATE">Private</option>
        </select>
      </label>
      <button className="btn btn-main" disabled={busy}>
        Create address
      </button>
    </form>
  );
}
