import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { parseAddress } from "./address";
import { HttpError, readInput } from "./admin-route";
import { db } from "./db";
import { env } from "./env";
import { clientIp, ipKey } from "./ip";
import { addMiss, allowLocal, allowOpening, clearMisses, countMisses } from "./ratelimit";
import { verifyTurnstile } from "./turnstile";
import { OPEN_WAIT_SECONDS } from "./wait";

export const MAX_MISSES = 6;
const REQUESTS_PER_MINUTE = 90;
const LIST_SIZE = 50;

export const challengeSchema = { token: z.string().max(4096).optional() };

export function limitRequests(request: Request): string {
  const ip = clientIp(request.headers);
  if (!allowLocal(`inbox:${ipKey(ip)}`, REQUESTS_PER_MINUTE, 60)) {
    throw new HttpError(429, "Too many requests. Wait a minute.");
  }
  return ip;
}

export async function guardedInput<S extends z.ZodType<{ token?: string }>>(
  request: Request,
  schema: S,
) {
  const ip = limitRequests(request);
  const input = await readInput(request, schema);
  if ((await countMisses(ipKey(ip))) >= MAX_MISSES) {
    if (!input.token || !(await verifyTurnstile(input.token, ip))) {
      throw new HttpError(403, "challenge");
    }
    await clearMisses(ipKey(ip));
  }
  return { ip, input };
}

const digest = (target: string) =>
  createHash("sha256").update(target).digest("base64url").slice(0, 22);

export const recordMiss = (ip: string, target: string) => addMiss(ipKey(ip), digest(target));

export async function limitOpenings(ip: string, address: string) {
  if (await allowOpening(ipKey(ip), digest(address), OPEN_WAIT_SECONDS)) return;
  throw new HttpError(429, "Wait a few seconds before opening another inbox.", {
    "retry-after": String(OPEN_WAIT_SECONDS),
  });
}

// Missing, private, disabled or empty: same query and same result.
function visibleIn(address: string): Prisma.MailboxWhereInput {
  const parsed = parseAddress(address.includes("@") ? address : `${address}@${env().MAIL_DOMAIN}`);
  const valid = parsed?.domain === env().MAIL_DOMAIN;
  return {
    localPart: valid ? parsed.localPart : "",
    domain: env().MAIL_DOMAIN,
    visibility: "PUBLIC",
    active: true,
  };
}

export async function listPublicMessages(address: string) {
  const messages = await db().message.findMany({
    where: { mailbox: visibleIn(address) },
    orderBy: { receivedAt: "desc" },
    take: LIST_SIZE,
    select: {
      id: true,
      fromAddress: true,
      fromName: true,
      subject: true,
      receivedAt: true,
      _count: { select: { attachments: true } },
    },
  });
  return messages.map(({ _count, ...message }) => ({ ...message, attachments: _count.attachments }));
}

export function getPublicMessage(address: string, id: string) {
  return db().message.findFirst({
    where: { id, mailbox: visibleIn(address) },
    omit: { inboundId: true, mailboxId: true, sizeBytes: true, sentAt: true },
    include: {
      attachments: {
        select: { id: true, filename: true, contentType: true, sizeBytes: true, status: true },
      },
    },
  });
}

export function getPublicAttachment(id: string) {
  return db().attachment.findFirst({
    where: { id, message: { mailbox: { visibility: "PUBLIC", active: true } } },
  });
}
