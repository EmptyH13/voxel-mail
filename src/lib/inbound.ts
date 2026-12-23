import "server-only";
import PostalMime from "postal-mime";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { parseAddress } from "./address";
import { planAttachments, type PlannedAttachment } from "./attachments";
import { isBlocked } from "./blocked-senders";
import { db } from "./db";
import { env } from "./env";
import { deleteObject, getObject, putObject } from "./r2";

const MAX_TEXT = 500_000;
const MAX_HTML = 1_500_000;
const UPLOAD_CONCURRENCY = 5;

export const checkSchema = z.object({ to: z.string().min(3).max(320) });

export const inboundSchema = z.object({
  id: z.uuid(),
  to: z.string().min(3).max(320),
  from: z.string().max(998),
  receivedAt: z.iso.datetime(),
});

export type InboundResult = "stored" | "duplicate" | "discarded" | "blocked" | "missing";

export async function findReceivingMailbox(address: string) {
  const parsed = parseAddress(address);
  if (!parsed || parsed.domain !== env().MAIL_DOMAIN) return null;
  return db().mailbox.findFirst({
    where: { ...parsed, active: true },
    select: { id: true, adminId: true },
  });
}

function clean(value: string | undefined, max: number): string | null {
  if (!value) return null;
  // PostgreSQL does not accept NUL in text columns.
  return value.slice(0, max).replaceAll("\0", "").toWellFormed() || null;
}

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  const year = date.getUTCFullYear();
  return year >= 1970 && year <= 9999 ? date : null;
}

async function parseRaw(raw: ArrayBuffer) {
  try {
    return await PostalMime.parse(raw, { attachmentEncoding: "arraybuffer" });
  } catch (error) {
    console.error("Could not parse the email", error);
    return null;
  }
}

function toBytes(content: ArrayBuffer | Uint8Array | string): Uint8Array<ArrayBuffer> {
  if (typeof content === "string") return new TextEncoder().encode(content);
  return new Uint8Array(content);
}

async function availableStorage(): Promise<number> {
  const used = await db().attachment.aggregate({
    where: { status: "STORED" },
    _sum: { sizeBytes: true },
  });
  return env().R2_STORAGE_LIMIT_MB * 1024 * 1024 - (used._sum.sizeBytes ?? 0);
}

async function upload(items: { key: string; attachment: PlannedAttachment }[]) {
  for (let i = 0; i < items.length; i += UPLOAD_CONCURRENCY) {
    await Promise.all(
      items
        .slice(i, i + UPLOAD_CONCURRENCY)
        .map(({ key, attachment }) => putObject(key, attachment.content, attachment.contentType)),
    );
  }
}

export async function processInbound(input: z.infer<typeof inboundSchema>): Promise<InboundResult> {
  const rawKey = `raw/${input.id}.eml`;

  const existing = await db().message.findUnique({
    where: { inboundId: input.id },
    select: { id: true },
  });
  if (existing) {
    await deleteObject(rawKey);
    return "duplicate";
  }

  const mailbox = await findReceivingMailbox(input.to);
  if (!mailbox) {
    await deleteObject(rawKey);
    return "discarded";
  }

  const raw = await getObject(rawKey);
  if (!raw) return "missing";

  const email = await parseRaw(raw);
  if (await isBlocked(mailbox.adminId, [email?.from?.address, input.from])) {
    await deleteObject(rawKey);
    return "blocked";
  }
  const planned = planAttachments(
    (email?.attachments ?? []).map((attachment) => ({
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      contentId: attachment.contentId,
      content: toBytes(attachment.content),
    })),
    await availableStorage(),
  );
  // Keys depend on the inbound id: a retry overwrites instead of duplicating.
  const items = planned.map((attachment, index) => ({
    key: `att/${input.id}/${index}`,
    attachment,
  }));
  const stored = items.filter(({ attachment }) => attachment.status === "STORED");
  await upload(stored);

  let result: InboundResult = "stored";
  try {
    await db().message.create({
      data: {
        inboundId: input.id,
        mailboxId: mailbox.id,
        fromAddress: clean(email?.from?.address || input.from, 320) ?? "unknown",
        fromName: clean(email?.from?.name, 200),
        toAddress: input.to.trim().toLowerCase(),
        subject: clean(email?.subject, 500) ?? "(no subject)",
        text: email
          ? clean(email.text, MAX_TEXT)
          : "The content of this email could not be read.",
        html: clean(email?.html, MAX_HTML),
        truncated:
          (email?.text?.length ?? 0) > MAX_TEXT || (email?.html?.length ?? 0) > MAX_HTML,
        sizeBytes: raw.byteLength,
        sentAt: parseDate(email?.date),
        receivedAt: new Date(input.receivedAt),
        attachments: {
          create: items.map(({ key, attachment: { content: _content, ...data } }) => ({
            ...data,
            r2Key: data.status === "STORED" ? key : null,
          })),
        },
      },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
    if (error.code === "P2002") {
      result = "duplicate";
    } else if (error.code === "P2003" || error.code === "P2025") {
      // The address was deleted while the email was being processed.
      await Promise.all(stored.map(({ key }) => deleteObject(key)));
      result = "discarded";
    } else {
      throw error;
    }
  }

  await deleteObject(rawKey);
  return result;
}
