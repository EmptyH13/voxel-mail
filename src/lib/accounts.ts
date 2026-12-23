import "server-only";
import { z } from "zod";
import type { Account, Mailbox, Prisma } from "@/generated/prisma/client";
import { HttpError } from "./admin-route";
import { audit } from "./audit";
import { encrypt } from "./crypto";
import { db } from "./db";

export const SECRET_COLUMNS = {
  password: "passwordEnc",
  keyRecovery: "keyRecoveryEnc",
  securityMail: "securityMailEnc",
} as const;

export type SecretField = keyof typeof SECRET_COLUMNS;
export const secretContext = (id: string, field: SecretField) => `account:${id}:${field}`;

// Missing: unchanged. null or empty: deleted.
const secret = (max: number) => z.string().max(max).nullable().optional();

const fields = {
  platform: z.string().trim().min(1).max(80),
  mail: z.string().trim().min(1).max(320),
  password: secret(1000),
  keyRecovery: secret(5000),
  securityMail: secret(320),
  notes: z.string().trim().max(5000).nullable().optional(),
  mailboxId: z.uuid().nullable().optional(),
  makePrivate: z.boolean().optional(),
};

export const createAccountSchema = z.object(fields);
export const updateAccountSchema = z.object(fields).partial();
type AccountInput = z.infer<typeof updateAccountSchema>;

export function secretData(id: string, input: AccountInput) {
  const data: Partial<Record<(typeof SECRET_COLUMNS)[SecretField], string | null>> = {};
  for (const field of Object.keys(SECRET_COLUMNS) as SecretField[]) {
    const value = input[field];
    if (value === undefined) continue;
    data[SECRET_COLUMNS[field]] = value ? encrypt(value, secretContext(id, field)) : null;
  }
  return data;
}

export async function assertMailbox(mailboxId: string | null | undefined, adminId: string) {
  if (!mailboxId) return;
  const exists = await db().mailbox.findFirst({
    where: { id: mailboxId, adminId },
    select: { id: true },
  });
  if (!exists) throw new HttpError(400, "The linked address no longer exists.");
}

export async function makeMailboxPrivate(mailboxId: string, adminId: string, ip: string) {
  const mailbox = await db().mailbox.findFirst({ where: { id: mailboxId, adminId } });
  if (mailbox?.visibility !== "PUBLIC") return;
  await db().mailbox.update({ where: { id: mailboxId }, data: { visibility: "PRIVATE" } });
  await audit({
    action: "mailbox_update",
    adminId,
    ip,
    targetType: "mailbox",
    targetId: mailboxId,
    meta: { address: `${mailbox.localPart}@${mailbox.domain}`, visibility: "PRIVATE" },
  });
}

export const accountInclude = {
  mailbox: { select: { id: true, localPart: true, domain: true, visibility: true } },
} satisfies Prisma.AccountInclude;

export function toAccountDto(
  account: Account & {
    mailbox: Pick<Mailbox, "id" | "localPart" | "domain" | "visibility"> | null;
  },
) {
  const { adminId: _, passwordEnc, keyRecoveryEnc, securityMailEnc, mailbox, ...rest } = account;
  return {
    ...rest,
    has: {
      password: passwordEnc !== null,
      keyRecovery: keyRecoveryEnc !== null,
      securityMail: securityMailEnc !== null,
    },
    mailbox: mailbox && {
      id: mailbox.id,
      address: `${mailbox.localPart}@${mailbox.domain}`,
      visibility: mailbox.visibility,
    },
  };
}
