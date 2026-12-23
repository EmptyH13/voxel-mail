"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/locale";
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
  sound: boolean;
  onToggleSound: () => void;
}) {
  const { inbox, error, onClose, onReload } = props;
  const { t, translate } = useLocale();
  const [copied, setCopied] = useState<boolean | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [openId]);

  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), 5000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      aria-label={t.inboxOf(inbox.address)}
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
            {t.backToInbox}
          </button>
        ) : (
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            <ReloadButton
              onReload={onReload}
              disabled={Boolean(props.challenge)}
              waitSeconds={RELOAD_WAIT_SECONDS}
            />
            <IconButton label={t.copyLink} onClick={copyLink}>
              <path d="M6.5 9.5l3-3M7 4.5l1.2-1.2a3 3 0 0 1 4.3 4.3L11.3 8.8M9 11.5l-1.2 1.2a3 3 0 0 1-4.3-4.3L4.7 7.2" />
            </IconButton>
            <IconButton
              label={props.sound ? t.soundOn : t.soundOff}
              onClick={props.onToggleSound}
            >
              <path d="M2 6v4h2.5L8 13V3L4.5 6z" />
              <path d={props.sound ? "M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.3 6.3 0 0 1 0 9" : "M10.5 6l4 4M14.5 6l-4 4"} />
            </IconButton>
            <button className="btn" type="button" onClick={onClose}>
              {t.close}
            </button>
          </div>
        )}
      </header>
      <p className="border-b-2 border-edge bg-night px-4 py-2 text-sm text-gold">
        {t.publicWarning}
      </p>
      {copied !== null && (
        <p role="status" className="border-b-2 border-edge px-4 py-2 text-sm">
          {copied ? t.linkCopied : t.copyFailed}
        </p>
      )}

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
                  <span className="mt-0.5 block truncate font-semibold">{translate(message.subject)}</span>
                  {message.attachments > 0 && (
                    <span className="text-sm text-muted">
                      {t.attachmentCount(message.attachments)}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid place-items-center py-10 text-center">
            <p className="font-pixel text-2xl">{t.noMessages}</p>
            <p className="mt-1 max-w-xs text-muted">{t.keepOpen}</p>
          </div>
        )}
      </div>
    </section>
  );
}

function IconButton(props: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      className="btn px-3"
      type="button"
      title={props.label}
      aria-label={props.label}
      onClick={props.onClick}
    >
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 fill-none stroke-current stroke-[1.5]">
        {props.children}
      </svg>
    </button>
  );
}

function Message({ address, id }: { address: string; id: string }) {
  const { t, translate } = useLocale();
  const [message, setMessage] = useState<MessageDto | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetchMessage(address, id, controller.signal)
      .then(setMessage)
      .catch((reason: Error) => {
        if (!controller.signal.aborted) {
          setError(reason.message || "check");
        }
      });
    return () => controller.abort();
  }, [address, id]);

  if (!message) {
    return <p className={error ? "text-redstone" : "text-muted"}>{error ? (error === "check" ? t.needsCheck : translate(error)) : t.loading}</p>;
  }
  return <MessageView message={message} attachmentHref={(file) => `/api/inbox/attachments/${file}`} />;
}
