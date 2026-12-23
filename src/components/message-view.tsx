"use client";

import { useMemo, useState } from "react";
import type { AttachmentDto, MessageDto } from "@/lib/dto";
import { formatBytes, formatDate } from "@/lib/format";
import { buildMailDocument } from "@/lib/mail-html";

const OMITTED: Record<Exclude<AttachmentDto["status"], "STORED">, string> = {
  BLOCKED_TYPE: "Skipped: file type not allowed",
  TOO_LARGE: "Skipped: the email is over 10 MB",
  TOO_MANY: "Skipped: too many attachments",
  STORAGE_FULL: "Skipped: storage is full",
};

export function MessageView({
  message,
  attachmentHref,
}: {
  message: MessageDto;
  attachmentHref: (id: string) => string;
}) {
  const [mode, setMode] = useState<"html" | "text">(message.html ? "html" : "text");
  const [loadImages, setLoadImages] = useState(false);
  const mail = useMemo(
    () => (message.html ? buildMailDocument(message.html, location.origin, loadImages) : null),
    [message.html, loadImages],
  );

  return (
    <article className="flex min-w-0 flex-col gap-4">
      <header>
        <h2 className="text-2xl break-words">{message.subject}</h2>
        <p className="mt-2 break-all">
          {message.fromName && <strong>{message.fromName} </strong>}
          <span className="text-muted">{message.fromAddress}</span>
        </p>
        <p className="text-sm text-muted">{formatDate(message.receivedAt)}</p>
      </header>

      <div className="flex flex-wrap gap-2">
        {message.html && message.text && (
          <button
            className="btn"
            type="button"
            onClick={() => setMode(mode === "html" ? "text" : "html")}
          >
            {mode === "html" ? "Show plain text" : "Show formatted"}
          </button>
        )}
        {mode === "html" && mail?.remoteImages && !loadImages && (
          <button className="btn" type="button" onClick={() => setLoadImages(true)}>
            Load images
          </button>
        )}
      </div>
      {mode === "html" && mail?.remoteImages && !loadImages && (
        <p className="text-sm text-muted">
          Remote images are blocked: they can tell the sender that you opened the email.
        </p>
      )}
      {message.truncated && (
        <p className="text-sm text-gold">This email was very long and was saved cut short.</p>
      )}

      {mode === "html" && mail ? (
        <iframe
          key={String(loadImages)}
          title="Email content"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          srcDoc={mail.document}
          className="h-[60dvh] w-full border-2 border-edge bg-white"
        />
      ) : (
        <pre className="max-h-[60dvh] overflow-auto border-2 border-edge bg-night p-4 font-sans break-words whitespace-pre-wrap">
          {message.text || "This email has no text."}
        </pre>
      )}

      {message.attachments.length > 0 && (
        <section>
          <h3 className="text-lg">Attachments</h3>
          <ul className="mt-2 grid gap-2">
            {message.attachments.map((file) => (
              <li
                key={file.id}
                className="flex flex-wrap items-center justify-between gap-2 border-2 border-edge bg-night px-3 py-2"
              >
                <span className="min-w-0 break-all">
                  {file.filename}{" "}
                  <span className="text-sm text-muted">{formatBytes(file.sizeBytes)}</span>
                </span>
                {file.status === "STORED" ? (
                  <a className="btn" href={attachmentHref(file.id)} rel="noreferrer">
                    Download
                  </a>
                ) : (
                  <span className="text-sm text-gold">{OMITTED[file.status]}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
