"use client";

import Link from "next/link";
import { useState } from "react";
import { MessageView } from "@/components/message-view";
import { ReloadButton } from "@/components/reload-button";
import { RelativeTime } from "@/components/relative-time";
import type { MailboxDto, MessageDto, MessageSummaryDto, Page } from "@/lib/dto";
import { Switch } from "./switch";
import { Pager, query, Status, useApi, useDebounced, usePanel } from "./panel";

export function Inbox({ mailboxId }: { mailboxId: string }) {
  const { api, notify, confirm, base } = usePanel();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDebounced(search);
  const mailbox = useApi<Pick<MailboxDto, "address" | "visibility" | "active">>(
    `/mailboxes/${mailboxId}`,
  );
  const { data, error, reload } = useApi<Page<MessageSummaryDto>>(
    `/mailboxes/${mailboxId}/messages${query({ q, page })}`,
    10_000,
  );
  const items = data?.items ?? [];
  const allSelected = items.length > 0 && items.every(({ id }) => selected.has(id));

  function goTo(next: number) {
    setPage(next);
    setSelected(new Set());
  }

  function toggle(id: string) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  }

  async function remove(body: { ids: string[] } | { all: true }, title: string, action: string) {
    const accepted = await confirm({
      title,
      body: "Attachments will be deleted too. This cannot be undone.",
      action,
    });
    if (!accepted) return;
    try {
      const { deleted } = await api<{ deleted: number }>(`/mailboxes/${mailboxId}/messages`, {
        method: "DELETE",
        body,
      });
      notify(deleted === 1 ? "Message deleted." : `${deleted} messages deleted.`);
      if ("all" in body || (openId && body.ids.includes(openId))) setOpenId(null);
      setSelected(new Set());
    } catch (reason) {
      notify((reason as Error).message, true);
    }
    reload();
  }

  async function block(sender: string) {
    const accepted = await confirm({
      title: `Block ${sender}`,
      body: "New mail from this sender will be thrown away in all your addresses. You can undo it in Mail.",
      action: "Block sender",
    });
    if (!accepted) return;
    try {
      await api("/senders", { method: "POST", body: { sender } });
      notify("Sender blocked.");
    } catch (reason) {
      notify((reason as Error).message, true);
    }
  }

  async function update(body: Partial<Pick<MailboxDto, "visibility" | "active">>, message: string) {
    try {
      await api(`/mailboxes/${mailboxId}`, { method: "PATCH", body });
      notify(message);
    } catch (reason) {
      notify((reason as Error).message, true);
    }
    mailbox.reload();
  }

  const openSender = items.find(({ id }) => id === openId)?.fromAddress;

  if (mailbox.error && !mailbox.data) return <Status error={mailbox.error} />;

  return (
    <div className="grid grid-cols-1 gap-4">
      <div>
        <Link className="text-sm text-muted underline" href={`${base}/mail`} prefetch={false}>
          Back to Mail
        </Link>
        <h1 className="mt-1 text-3xl break-all">{mailbox.data?.address ?? "Inbox"}</h1>
        {mailbox.data && (
          <Controls {...mailbox.data} onChange={update} />
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-48 flex-1">
          <span className="label">Search by subject or sender</span>
          <input
            className="field"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              goTo(1);
            }}
          />
        </label>
        <ReloadButton onReload={reload} />
        <button
          className="btn text-redstone"
          type="button"
          disabled={!selected.size}
          onClick={() =>
            remove(
              { ids: [...selected] },
              selected.size === 1
                ? "Delete the selected message"
                : `Delete ${selected.size} messages`,
              "Delete",
            )
          }
        >
          Delete selected{selected.size > 0 && ` (${selected.size})`}
        </button>
        <button
          className="btn text-redstone"
          type="button"
          disabled={!data?.total && !q}
          onClick={() => remove({ all: true }, "Empty the whole inbox", "Empty inbox")}
        >
          Empty inbox
        </button>
      </div>

      {error && data && <p className="text-sm text-redstone">Could not refresh: {error}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section aria-label="Messages" className={openId ? "max-lg:hidden" : ""}>
          {!items.length ? (
            <Status
              error={data ? undefined : error}
              empty={
                data &&
                (q ? "No messages match." : "No messages yet. They will show up here on their own.")
              }
            />
          ) : (
            <>
              <label className="mb-2 flex min-h-8 items-center gap-3 px-3 text-sm text-muted">
                <input
                  type="checkbox"
                  className="size-5 accent-grass"
                  checked={allSelected}
                  onChange={() =>
                    setSelected(allSelected ? new Set() : new Set(items.map(({ id }) => id)))
                  }
                />
                Select this page
              </label>
              <ul className="slab">
                {items.map((message) => (
                  <li
                    key={message.id}
                    className={`flex items-start gap-3 border-edge px-3 not-first:border-t-2 ${message.id === openId ? "bg-stone-light" : ""}`}
                  >
                    <input
                      type="checkbox"
                      className="mt-4 size-5 shrink-0 accent-grass"
                      aria-label={`Select: ${message.subject}`}
                      checked={selected.has(message.id)}
                      onChange={() => toggle(message.id)}
                    />
                    <button
                      type="button"
                      className="min-w-0 flex-1 py-3 text-left"
                      onClick={() => setOpenId(message.id)}
                    >
                      <span className="flex justify-between gap-3 text-sm text-muted">
                        <span className="truncate">{message.fromName ?? message.fromAddress}</span>
                        <span className="shrink-0">
                          <RelativeTime date={message.receivedAt} />
                        </span>
                      </span>
                      <span className="block truncate font-semibold">{message.subject}</span>
                      {message.attachments > 0 && (
                        <span className="text-sm text-muted">
                          {message.attachments === 1
                            ? "1 attachment"
                            : `${message.attachments} attachments`}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              <Pager page={page} total={data!.total} pageSize={data!.pageSize} onChange={goTo} />
            </>
          )}
        </section>

        {openId ? (
          <section aria-label="Open message" className="slab min-w-0 p-4">
            <div className="mb-4 flex flex-wrap justify-between gap-2">
              <button className="btn" type="button" onClick={() => setOpenId(null)}>
                Close
              </button>
              {openSender?.includes("@") && (
                <button className="btn sm:ml-auto" type="button" onClick={() => block(openSender)}>
                  Block sender
                </button>
              )}
              <button
                className="btn text-redstone"
                type="button"
                onClick={() => remove({ ids: [openId] }, "Delete this message", "Delete")}
              >
                Delete message
              </button>
            </div>
            <OpenMessage key={openId} id={openId} />
          </section>
        ) : (
          items.length > 0 && (
            <p className="slab p-10 text-center text-muted max-lg:hidden">
              Pick a message to read it.
            </p>
          )
        )}
      </div>
    </div>
  );
}

function Controls(props: {
  visibility: MailboxDto["visibility"];
  active: boolean;
  onChange: (
    body: Partial<Pick<MailboxDto, "visibility" | "active">>,
    message: string,
  ) => Promise<void>;
}) {
  const { active, onChange } = props;
  const isPublic = props.visibility === "PUBLIC";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4">
      <Switch
        label={isPublic ? "Public" : "Private"}
        name="Anyone can open this inbox"
        on={isPublic}
        onToggle={() =>
          onChange(
            { visibility: isPublic ? "PRIVATE" : "PUBLIC" },
            isPublic ? "Now private." : "Now public.",
          )
        }
      />
      <Switch
        label={active ? "Active" : "Disabled"}
        name="This address receives mail"
        on={active}
        onToggle={() =>
          onChange({ active: !active }, active ? "No longer receives mail." : "Receiving mail again.")
        }
      />
      <p className="text-sm text-muted">
        {isPublic ? "Anyone with the address can read it." : "Only you can read it, here."}{" "}
        {!active && "New mail is rejected."}
      </p>
    </div>
  );
}

function OpenMessage({ id }: { id: string }) {
  const { data, error } = useApi<MessageDto>(`/messages/${id}`);
  if (!data) return <p className={error ? "text-redstone" : "text-muted"}>{error ?? "Loading…"}</p>;
  return (
    <MessageView message={data} attachmentHref={(file) => `/api/admin/attachments/${file}`} />
  );
}
