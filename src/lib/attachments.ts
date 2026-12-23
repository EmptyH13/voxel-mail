import type { AttachmentStatus } from "@/generated/prisma/enums";

export const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 25;

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const TEXT = "text";

type Signature = number[] | typeof TEXT;

const ALLOWED: Record<string, { mime: string; signature: Signature }> = {
  pdf: { mime: "application/pdf", signature: [0x25, 0x50, 0x44, 0x46] },
  png: { mime: "image/png", signature: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { mime: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
  jpeg: { mime: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
  gif: { mime: "image/gif", signature: [0x47, 0x49, 0x46, 0x38] },
  webp: { mime: "image/webp", signature: [0x52, 0x49, 0x46, 0x46] },
  txt: { mime: "text/plain", signature: TEXT },
  csv: { mime: "text/csv", signature: TEXT },
  ics: { mime: "text/calendar", signature: TEXT },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    signature: ZIP,
  },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    signature: ZIP,
  },
  pptx: {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    signature: ZIP,
  },
  odt: { mime: "application/vnd.oasis.opendocument.text", signature: ZIP },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", signature: ZIP },
};

const EXTENSION_BY_MIME = new Map(
  Object.entries(ALLOWED).map(([extension, { mime }]) => [mime, extension]),
);

export interface IncomingAttachment {
  filename: string | null;
  mimeType: string;
  contentId?: string;
  content: Uint8Array<ArrayBuffer>;
}

export interface PlannedAttachment {
  filename: string;
  contentType: string;
  sizeBytes: number;
  contentId: string | null;
  status: AttachmentStatus;
  content: Uint8Array<ArrayBuffer>;
}

function cleanFilename(name: string): string {
  const cleaned = name
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim();
  if (cleaned.length <= 150) return cleaned || "attachment";
  const dot = cleaned.lastIndexOf(".");
  const extension = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : "";
  return cleaned.slice(0, 150 - extension.length).toWellFormed() + extension;
}

function matches(content: Uint8Array, signature: Signature): boolean {
  if (signature === TEXT) return !content.subarray(0, 8192).includes(0);
  return signature.every((byte, index) => content[index] === byte);
}

function resolveType(filename: string, mimeType: string) {
  const extension = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  if (extension) return { filename, rule: ALLOWED[extension] };
  const inferred = EXTENSION_BY_MIME.get(mimeType.toLowerCase());
  return inferred
    ? { filename: `${filename}.${inferred}`, rule: ALLOWED[inferred] }
    : { filename, rule: undefined };
}

export function planAttachments(
  incoming: IncomingAttachment[],
  availableBytes: number,
): PlannedAttachment[] {
  let total = 0;
  let stored = 0;
  return incoming.slice(0, MAX_ATTACHMENTS * 2).map((attachment) => {
    const { filename, rule } = resolveType(
      cleanFilename(attachment.filename ?? "attachment"),
      attachment.mimeType,
    );
    const size = attachment.content.byteLength;
    let status: AttachmentStatus = "STORED";
    if (!rule || !matches(attachment.content, rule.signature)) status = "BLOCKED_TYPE";
    else if (total + size > MAX_TOTAL_BYTES) status = "TOO_LARGE";
    else if (stored >= MAX_ATTACHMENTS) status = "TOO_MANY";
    else if (total + size > availableBytes) status = "STORAGE_FULL";

    if (status === "STORED") {
      total += size;
      stored += 1;
    }
    return {
      filename,
      contentType: rule?.mime ?? "application/octet-stream",
      sizeBytes: size,
      contentId: attachment.contentId?.replace(/^<|>$/g, "").slice(0, 255) || null,
      status,
      content: attachment.content,
    };
  });
}
