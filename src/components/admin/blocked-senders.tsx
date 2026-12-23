"use client";

import { type FormEvent, useState } from "react";
import type { BlockedSenderDto } from "@/lib/dto";
import { Status, useApi, usePanel } from "./panel";

export function BlockedSenders() {
  const { api, notify } = usePanel();
  const { data, error, reload } = useApi<{ items: BlockedSenderDto[] }>("/senders");
  const [sender, setSender] = useState("");

  async function run(action: () => Promise<string>) {
    try {
      notify(await action());
    } catch (reason) {
      notify((reason as Error).message, true);
    }
    reload();
  }

  function add(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const { pattern } = await api<{ pattern: string }>("/senders", {
        method: "POST",
        body: { sender },
      });
      setSender("");
      return `${pattern} is blocked.`;
    });
  }

  return (
    <section>
      <h2 className="text-2xl">Blocked senders</h2>
      <p className="mt-1 mb-3 text-muted">
        Their new mail is thrown away in all your addresses. Messages you already have stay.
      </p>
      <form onSubmit={add} className="slab flex flex-wrap items-end gap-3 p-4">
        <label className="min-w-0 flex-1 basis-56">
          <span className="label">Email or whole domain</span>
          <input
            className="field"
            value={sender}
            onChange={(event) => setSender(event.target.value)}
            placeholder="spam@example.com or example.com"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={320}
            required
          />
        </label>
        <button className="btn btn-main">Block</button>
      </form>
      <div className="mt-3">
        {!data?.items.length ? (
          <Status error={error} empty={data && "Nobody is blocked."} />
        ) : (
          <ul className="slab">
            {data.items.map(({ id, pattern }) => (
              <li
                key={id}
                className="flex items-center justify-between gap-3 border-edge px-4 py-2 not-first:border-t-2"
              >
                <span className="min-w-0 break-all">{pattern}</span>
                <button
                  className="btn"
                  type="button"
                  aria-label={`Unblock ${pattern}`}
                  onClick={() =>
                    run(async () => {
                      await api(`/senders/${id}`, { method: "DELETE" });
                      return `${pattern} can write again.`;
                    })
                  }
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
