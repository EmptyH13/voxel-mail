"use client";

import { useEffect, useRef, useState } from "react";
import { MessageView } from "@/components/message-view";
import { ReloadButton } from "@/components/reload-button";
import { RelativeTime } from "@/components/relative-time";
import type { MessageDto } from "@/lib/dto";
import { RELOAD_WAIT_SECONDS } from "@/lib/wait";
import { fetchMessage, type OpenInbox } from "./use-inbox";

export function InboxPanel(props: {
  inbox: OpenInbox;
  error: string;
  challenge: React.ReactNode;
  onClose: () => void;
  onReload: () => Promise<void>;
}) {
  const { inbox, error, onClose, onReload } = props;
  const [openId, setOpenId] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [openId]);

  return (
    <section
      aria-label={`Inbox of ${inbox.address}`}
      className="slab pointer-events-auto flex max-h-[68dvh] min-h-0 w-full flex-col lg:max-h-full lg:self-start lg:w-[44vw] lg:max-w-2xl"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b-2 border-edge px-4 py-3">
        <h2
          ref={heading}
          tabIndex={-1}
          className="min-w-0 flex-1 text-2xl break-all outline-none max-sm:basis-full"
        >
          {inbox.address}
        </h2>
        {openId ? (
          <button className="btn" type="button" onClick={() => setOpenId(null)}>
            Back to inbox
          </button>
        ) : (
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            <ReloadButton
              onReload={onReload}
              disabled={Boolean(props.challenge)}
              waitSeconds={RELOAD_WAIT_SECONDS}
            />
            <button className="btn" type="button" onClick={onClose}>
              Close
            </button>
          </div>
        )}
      </header>
      <p className="border-b-2 border-edge bg-night px-4 py-2 text-sm text-gold">
        Anyone who knows this address can read its inbox.
      </p>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {props.challenge}
        {error && (
          <p role="alert" className="mb-3 text-sm text-redstone">
            {error}
          </p>
        )}
        {openId ? (
          <Message key={openId} address={inbox.address} id={openId} />
        ) : inbox.messages.length ? (
          <ul className="grid gap-2">
            {inbox.messages.map((message) => (
              <li key={message.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(message.id)}
                  className="block w-full border-2 border-edge bg-night px-4 py-3 text-left hover:bg-stone-light"
                >
                  <span className="flex justify-between gap-3 text-sm text-muted">
                    <span className="truncate">{message.fromName ?? message.fromAddress}</span>
                    <span className="shrink-0">
                      <RelativeTime date={message.receivedAt} />
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate font-semibold">{message.subject}</span>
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
        ) : (
          <div className="grid place-items-center py-10 text-center">
            <p className="font-pixel text-2xl">No messages here</p>
            <p className="mt-1 max-w-xs text-muted">
              Keep this open. New mail shows up here on its own.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function Message({ address, id }: { address: string; id: string }) {
  const [message, setMessage] = useState<MessageDto | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetchMessage(address, id, controller.signal)
      .then(setMessage)
      .catch((reason: Error) => {
        if (!controller.signal.aborted) {
          setError(reason.message || "Go back and complete the check to keep reading.");
        }
      });
    return () => controller.abort();
  }, [address, id]);

  if (!message) {
    return <p className={error ? "text-redstone" : "text-muted"}>{error || "Loading…"}</p>;
  }
  return <MessageView message={message} attachmentHref={(file) => `/api/inbox/attachments/${file}`} />;
}
