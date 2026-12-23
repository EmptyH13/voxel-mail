import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { parseAddress } from "./address";
import { HttpError, readInput } from "./admin-route";
import { db } from "./db";
import { env } from "./env";
import { clientIp } from "./ip";
import { addMiss, allowLocal, clearMisses, countMisses } from "./ratelimit";

export const MAX_MISSES = 6;
const REQUESTS_PER_MINUTE = 90;
const LIST_SIZE = 50;

export const challengeSchema = { token: z.string().max(4096).optional() };

async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: env().TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch (error) {
    console.error("Turnstile did not respond", String(error));
    return false;
  }
}

export function limitRequests(request: Request): string {
  const ip = clientIp(request.headers);
  if (!allowLocal(`inbox:${ip}`, REQUESTS_PER_MINUTE, 60)) {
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
  if ((await countMisses(ip)) >= MAX_MISSES) {
    if (!input.token || !(await verifyTurnstile(input.token, ip))) {
      throw new HttpError(403, "challenge");
    }
    await clearMisses(ip);
  }
  return { ip, input };
}

export const recordMiss = (ip: string, target: string) =>
  addMiss(ip, createHash("sha256").update(target).digest("base64url").slice(0, 22));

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
