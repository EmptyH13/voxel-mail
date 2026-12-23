import "server-only";
import { z } from "zod";
import { db } from "./db";

const DOMAIN = "(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z0-9-]{2,}";

// Either one address or a whole domain, stored as "@domain".
export const senderSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .transform((value) => (value.includes("@") ? value : `@${value}`))
  .refine((value) => new RegExp(`^[^\\s@]*@${DOMAIN}$`).test(value));

function patternsFor(address: string): string[] {
  const value = address.trim().toLowerCase();
  const at = value.lastIndexOf("@");
  if (at < 1) return [];
  const labels = value.slice(at + 1).split(".");
  return [value, ...labels.slice(0, -1).map((_, i) => `@${labels.slice(i).join(".")}`)];
}

export async function isBlocked(adminId: string, senders: (string | undefined)[]) {
  const patterns = senders.flatMap((sender) => (sender ? patternsFor(sender) : []));
  if (!patterns.length) return false;
  const match = await db().blockedSender.findFirst({
    where: { adminId, pattern: { in: patterns } },
    select: { id: true },
  });
  return match !== null;
}
