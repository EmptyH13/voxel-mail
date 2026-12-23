"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { RelativeTime } from "@/components/relative-time";
import type { AccountDto, Page, SecretField } from "@/lib/dto";
import { AccountForm } from "./account-form";
import { Pager, query, Status, useApi, useDebounced, usePanel } from "./panel";

const HIDE_AFTER_MS = 30_000;
export const SECRET_LABELS: Record<SecretField, string> = {
  password: "Password",
  keyRecovery: "Key recovery",
  securityMail: "Security mail",
};

export function Accounts() {
  const { api, notify, confirm } = usePanel();
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState("");
  const [order, setOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AccountDto | "new" | null>(null);
  const q = useDebounced(search);
  const { data, error, reload } = useApi<Page<AccountDto> & { platforms: string[] }>(
    `/accounts${query({ q, platform, order, page })}`,
  );
  const close = useCallback(() => setEditing(null), []);

  async function remove(account: AccountDto) {
    const accepted = await confirm({
      title: `Delete the ${account.platform} account`,
      body: `${account.mail} and its secrets will be deleted. This cannot be undone.`,
      action: "Delete account",
    });
    if (!accepted) return;
    try {
      await api(`/accounts/${account.id}`, { method: "DELETE" });
      notify("Account deleted.");
    } catch (reason) {
      notify((reason as Error).message, true);
    }
    reload();
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Accounts</h1>
        <button className="btn btn-main" type="button" onClick={() => setEditing("new")}>
          New account
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <label>
          <span className="label">Search by platform, mail or notes</span>
          <input
            className="field"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          <span className="label">Platform</span>
          <select
            className="field"
            value={platform}
            onChange={(event) => {
              setPlatform(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            {data?.platforms.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>
          <span className="label">Order</span>
          <select className="field" value={order} onChange={(event) => setOrder(event.target.value)}>
            <option value="desc">Newest first</option>
            <option value="asc">Oldest first</option>
          </select>
        </label>
      </div>

      {!data?.items.length ? (
        <Status
          error={error}
          empty={
            data && (q || platform ? "No accounts match." : "You have not saved any accounts yet.")
          }
        />
      ) : (
        <ul className="grid items-start gap-4 md:grid-cols-2">
          {data.items.map((account) => (
            <AccountCard
              key={`${account.id}:${account.editedAt}`}
              account={account}
              onEdit={() => setEditing(account)}
              onRemove={() => remove(account)}
            />
          ))}
        </ul>
      )}
      {data && <Pager page={page} total={data.total} pageSize={data.pageSize} onChange={setPage} />}

      {editing && (
        <AccountForm
          account={editing === "new" ? null : editing}
          platforms={data?.platforms ?? []}
          onClose={close}
          onSaved={() => {
            close();
            reload();
          }}
        />
      )}
    </div>
  );
}

function AccountCard(props: { account: AccountDto; onEdit: () => void; onRemove: () => void }) {
  const { account } = props;
  const { base, notify } = usePanel();

  async function copyMail() {
    try {
      await navigator.clipboard.writeText(account.mail);
      notify("Mail copied.");
    } catch {
      notify("The browser did not allow copying.", true);
    }
  }

  return (
    <li className="slab p-4">
      <h2 className="text-xl break-words">{account.platform}</h2>
      <p className="text-sm text-muted">
        Published <RelativeTime date={account.publishedAt} />
        {account.editedAt && (
          <>
            {" · "}Edited <RelativeTime date={account.editedAt} />
          </>
        )}
      </p>
      <dl className="mt-3 grid gap-3">
        <div>
          <dt className="text-sm text-muted">Mail</dt>
          <dd className="flex items-center justify-between gap-2">
            <span className="min-w-0 break-all">{account.mail}</span>
            <button className="btn" type="button" aria-label="Copy mail" onClick={copyMail}>
              Copy
            </button>
          </dd>
        </div>
        {(Object.keys(SECRET_LABELS) as SecretField[])
          .filter((field) => account.has[field])
          .map((field) => (
            <Secret key={field} accountId={account.id} field={field} />
          ))}
        {account.notes && (
          <div>
            <dt className="text-sm text-muted">Notes</dt>
            <dd className="max-h-40 overflow-y-auto break-words whitespace-pre-wrap">
              {account.notes}
            </dd>
          </div>
        )}
        {account.mailbox && (
          <div>
            <dt className="text-sm text-muted">Linked address</dt>
            <dd className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-all">
                {account.mailbox.address}
                {account.mailbox.visibility === "PUBLIC" && (
                  <span className="block text-sm text-gold">
                    This address is public: anyone can read its inbox
                  </span>
                )}
              </span>
              <Link
                className="btn shrink-0"
                href={`${base}/mail/${account.mailbox.id}`}
                prefetch={false}
              >
                Open inbox
              </Link>
            </dd>
          </div>
        )}
      </dl>
      <div className="mt-4 flex gap-2">
        <button className="btn" type="button" onClick={props.onEdit}>
          Edit
        </button>
        <button className="btn text-redstone" type="button" onClick={props.onRemove}>
          Delete
        </button>
      </div>
    </li>
  );
}

function Secret({ accountId, field }: { accountId: string; field: SecretField }) {
  const { api, notify } = usePanel();
  const [value, setValue] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const label = SECRET_LABELS[field];
  useEffect(() => () => clearTimeout(timer.current), []);

  const reveal = async (via: "show" | "copy") =>
    (
      await api<{ value: string }>(`/accounts/${accountId}/reveal`, {
        method: "POST",
        body: { field, via },
      })
    ).value;

  async function toggle() {
    clearTimeout(timer.current);
    if (value !== null) return setValue(null);
    try {
      setValue(await reveal("show"));
      timer.current = setTimeout(() => setValue(null), HIDE_AFTER_MS);
    } catch (error) {
      notify((error as Error).message, true);
    }
  }

  async function copy() {
    try {
      const secret = await reveal("copy");
      await navigator.clipboard.writeText(secret).catch(() => {
        throw new Error("The browser did not allow copying.");
      });
      notify(`${label} copied.`);
    } catch (error) {
      notify((error as Error).message, true);
    }
  }

  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 flex-1 font-mono break-all whitespace-pre-wrap">
          {value ?? <span aria-label="Hidden">••••••••</span>}
        </span>
        <span className="flex gap-2">
          <button
            className="btn"
            type="button"
            aria-label={`${value === null ? "Show" : "Hide"} ${label}`}
            onClick={toggle}
          >
            {value === null ? "Show" : "Hide"}
          </button>
          <button className="btn" type="button" aria-label={`Copy ${label}`} onClick={copy}>
            Copy
          </button>
        </span>
      </dd>
    </div>
  );
}
