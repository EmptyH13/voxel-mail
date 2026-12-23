"use client";

import { useMemo, useState } from "react";
import type { MessageDto } from "@/lib/dto";
import { findCode, visibleText } from "@/lib/find-code";
import { formatBytes, formatDate } from "@/lib/format";
import { buildMailDocument } from "@/lib/mail-html";
import { CodeBanner } from "./code-banner";
import { useLocale } from "./locale";

export function MessageView({
  message,
  attachmentHref,
}: {
  message: MessageDto;
  attachmentHref: (id: string) => string;
}) {
  const { t, translate, locale } = useLocale();
  const [mode, setMode] = useState<"html" | "text">(message.html ? "html" : "text");
  const [loadImages, setLoadImages] = useState(false);
  const mail = useMemo(
    () => (message.html ? buildMailDocument(message.html, location.origin, loadImages) : null),
    [message.html, loadImages],
  );
  const code = useMemo(
    () =>
      findCode(`${message.subject} \n ${message.html ? visibleText(message.html) : (message.text ?? "")}`),
    [message.subject, message.html, message.text],
  );

  return (
    <article className="flex min-w-0 flex-col gap-4">
      <header>
        <h2 className="text-2xl break-words">{translate(message.subject)}</h2>
        <p className="mt-2 break-all">
          {message.fromName && <strong>{message.fromName} </strong>}
          <span className="text-muted">{message.fromAddress}</span>
        </p>
        <p className="text-sm text-muted">{formatDate(message.receivedAt, locale)}</p>
      </header>
      {code && <CodeBanner code={code} />}

      <div className="flex flex-wrap gap-2">
        {message.html && message.text && (
          <button
            className="btn"
            type="button"
            onClick={() => setMode(mode === "html" ? "text" : "html")}
          >
            {mode === "html" ? t.showPlain : t.showFormatted}
          </button>
        )}
        {mode === "html" && mail?.remoteImages && !loadImages && (
          <button className="btn" type="button" onClick={() => setLoadImages(true)}>
            {t.loadImages}
          </button>
        )}
      </div>
      {mode === "html" && mail?.remoteImages && !loadImages && (
        <p className="text-sm text-muted">{t.imagesBlocked}</p>
      )}
      {message.truncated && (
        <p className="text-sm text-gold">{t.truncated}</p>
      )}

      {mode === "html" && mail ? (
        <iframe
          key={String(loadImages)}
          title={t.emailContent}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          srcDoc={mail.document}
          className="h-[60dvh] w-full border-2 border-edge bg-white"
        />
      ) : (
        <pre className="max-h-[60dvh] overflow-auto border-2 border-edge bg-night p-4 font-sans break-words whitespace-pre-wrap">
          {message.text ? translate(message.text) : t.noText}
        </pre>
      )}

      {message.attachments.length > 0 && (
        <section>
          <h3 className="text-lg">{t.attachments}</h3>
          <ul className="mt-2 grid gap-2">
            {message.attachments.map((file) => (
              <li
                key={file.id}
                className="flex flex-wrap items-center justify-between gap-2 border-2 border-edge bg-night px-3 py-2"
              >
                <span className="min-w-0 break-all">
                  {file.filename}{" "}
                  <span className="text-sm text-muted">{formatBytes(file.sizeBytes, locale)}</span>
                </span>
                {file.status === "STORED" ? (
                  <a className="btn" href={attachmentHref(file.id)} rel="noreferrer">
                    {t.download}
                  </a>
                ) : (
                  <span className="text-sm text-gold">{t.skipped[file.status]}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
