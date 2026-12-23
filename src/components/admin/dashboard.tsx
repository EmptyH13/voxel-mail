"use client";

import { useState } from "react";
import type { AuditDto, Page, StatsDto } from "@/lib/dto";
import { RelativeTime } from "@/components/relative-time";
import { formatBytes, formatDate } from "@/lib/format";
import { Pager, query, Status, useApi } from "./panel";

const startOfToday = () => new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
const META_LABELS: Record<string, string> = {
  address: "address",
  messages: "messages",
  platform: "platform",
  visibility: "visibility",
  active: "active",
  field: "field",
  via: "via",
  device: "device",
  minutes: "minutes",
  username: "username",
  addresses: "addresses",
  sender: "sender",
};
const META_VALUES: Record<string, string> = {
  PUBLIC: "public",
  PRIVATE: "private",
  true: "yes",
  false: "no",
  password: "password",
  keyRecovery: "key recovery",
  securityMail: "security mail",
  show: "show",
  copy: "copy",
};

export function Dashboard() {
  const [dismissed, setDismissed] = useState(false);
  const [since] = useState(startOfToday);
  const { data, error } = useApi<StatsDto>(`/stats${query({ since })}`, 60_000);

  return (
    <div className="grid grid-cols-1 gap-8">
      <section>
        <h1 className="mb-4 text-3xl">Overview</h1>
        {data?.passwordKnown && (
          <p role="alert" className="slab mb-4 p-4 text-redstone">
            Someone entered your correct password without a valid phone code on{" "}
            {formatDate(data.passwordKnown.createdAt)}
            {data.passwordKnown.ip && `, from ${data.passwordKnown.ip}`}. They did not get in. If it was
            not you, change your password now.
          </p>
        )}
        {data?.failedSignIns && !dismissed && (
          <FailedSignIns {...data.failedSignIns} onClose={() => setDismissed(true)} />
        )}
        {data ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Messages today" value={data.today} />
            <Stat label="Messages in total" value={data.messages} />
            <Stat
              label="Active addresses"
              value={data.activeMailboxes}
              note={`of ${data.mailboxes.toLocaleString("en")} created`}
            />
            <Stat label="Accounts" value={data.accounts} />
            <Storage used={data.storageBytes} limit={data.storageLimitBytes} />
            {data.lastBackup && (
              <p className="text-sm text-muted sm:col-span-2 lg:col-span-4">
                Last encrypted backup: <RelativeTime date={data.lastBackup} />
              </p>
            )}
          </div>
        ) : (
          <Status error={error} />
        )}
      </section>
      <AuditLog />
    </div>
  );
}

function FailedSignIns(props: {
  count: number;
  ip: string | null;
  createdAt: string;
  onClose: () => void;
}) {
  const { count, ip, createdAt } = props;
  return (
    <div role="status" className="slab mb-4 flex flex-wrap items-center gap-3 p-4">
      <p className="min-w-0 flex-1 basis-64 text-gold">
        {count === 1 ? "1 failed sign-in" : `${count} failed sign-ins`} since your previous visit.{" "}
        <span className="text-muted">
          Last one: {formatDate(createdAt)}
          {ip && `, from ${ip}`}. If it was not you, change your password.
        </span>
      </p>
      <button className="btn" type="button" onClick={props.onClose}>
        Got it
      </button>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="slab p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold">{value.toLocaleString("en")}</p>
      {note && <p className="text-sm text-muted">{note}</p>}
    </div>
  );
}

function Storage({ used, limit }: { used: number; limit: number }) {
  const percent = Math.min(100, (used / limit) * 100);
  return (
    <div className="slab p-4 sm:col-span-2 lg:col-span-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted">Attachments stored in R2</p>
        <p>
          <strong>{formatBytes(used)}</strong>{" "}
          <span className="text-muted">of {formatBytes(limit)} free</span>
        </p>
      </div>
      <div
        role="meter"
        aria-label="R2 space used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="mt-3 h-4 border-2 border-edge bg-night"
      >
        <div
          className={`h-full ${percent >= 80 ? "bg-gold" : "bg-grass"}`}
          style={{ width: `${percent}%`, minWidth: used ? 2 : 0 }}
        />
      </div>
      {percent >= 80 && (
        <p className="mt-2 text-sm text-gold">
          Space is running low. Delete messages with attachments to free some up.
        </p>
      )}
    </div>
  );
}

function AuditLog() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const { data, error } = useApi<Page<AuditDto> & { actions: Record<string, string> }>(
    `/audit${query({ page, action })}`,
  );

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl">Activity log</h2>
        {data && (
          <label className="w-full sm:w-64">
            <span className="label">Action</span>
            <select
              className="field"
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              {Object.entries(data.actions).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!data?.items.length ? (
        <Status error={error} empty={data && "No activity matches this filter."} />
      ) : (
        <div className="slab overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                {["Date", "Action", "Details", "User", "IP"].map((title) => (
                  <th key={title} className="px-4 py-3 font-normal">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id} className="border-t border-edge align-top">
                  <td className="px-4 py-2.5 whitespace-nowrap">{formatDate(item.createdAt)}</td>
                  <td className="px-4 py-2.5">{data.actions[item.action] ?? item.action}</td>
                  <td className="px-4 py-2.5 break-words text-muted">
                    {Object.entries(item.meta ?? {})
                      .map(([k, v]) => `${META_LABELS[k] ?? k}: ${META_VALUES[String(v)] ?? v}`)
                      .join(", ")}
                  </td>
                  <td className="px-4 py-2.5">{item.username ?? "—"}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{item.ip ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <Pager page={page} total={data.total} pageSize={data.pageSize} onChange={setPage} />
      )}
    </section>
  );
}
