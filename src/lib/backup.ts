import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { env } from "./env";
import { getObject, putObject } from "./r2";

const PAGE = 100;
const MAX_PART_MESSAGES = 1000;
const MAX_PART_CHARS = 20_000_000;
// Above this size a daily copy would use up Neon's free transfer, so it becomes weekly.
const DAILY_LIMIT_BYTES = 100_000_000;

export const backupSchema = z.object({
  day: z.iso.date(),
  cursor: z.object({ part: z.number().int().min(1).max(999), after: z.uuid() }).nullable(),
});
type Cursor = z.infer<typeof backupSchema>["cursor"];

const partKey = (day: string, part: number) =>
  `backup/${day}/${String(part).padStart(3, "0")}.bin`;
const manifestKey = (day: string) => `backup/${day}/done.json`;
const key = () =>
  Buffer.from(hkdfSync("sha256", Buffer.from(env().ENCRYPTION_KEY, "hex"), "", "backup", 32));

async function writePart(day: string, part: number, data: unknown) {
  const name = partKey(day, part);
  const iv = randomBytes(12);
  // The object name is authenticated, so parts cannot be swapped or renamed.
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(name));
  const plain = await promisify(gzip)(JSON.stringify(data));
  const sealed = Buffer.concat([cipher.update(plain), cipher.final()]);
  await putObject(
    name,
    new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), sealed])),
    "application/octet-stream",
  );
}

async function readPart<T>(day: string, part: number): Promise<T> {
  const name = partKey(day, part);
  const stored = await getObject(name);
  if (!stored) throw new Error(`Missing ${name}`);
  const bytes = Buffer.from(stored);
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12), {
    authTagLength: 16,
  })
    .setAAD(Buffer.from(name))
    .setAuthTag(bytes.subarray(12, 28));
  const plain = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
  return JSON.parse((await promisify(gunzip)(plain)).toString("utf8")) as T;
}

const readBase = async () => ({
  admins: await db().admin.findMany(),
  mailboxes: await db().mailbox.findMany(),
  accounts: await db().account.findMany(),
  blockedSenders: await db().blockedSender.findMany(),
  auditLogs: await db().auditLog.findMany(),
});

async function readMessages(after: string | undefined) {
  const items: Prisma.MessageGetPayload<{ include: { attachments: true } }>[] = [];
  let chars = 0;
  for (;;) {
    const page = await db().message.findMany({
      where: after ? { id: { gt: after } } : undefined,
      orderBy: { id: "asc" },
      take: PAGE,
      include: { attachments: true },
    });
    items.push(...page);
    after = page.at(-1)?.id ?? after;
    for (const { text, html } of page) chars += (text?.length ?? 0) + (html?.length ?? 0);
    if (page.length < PAGE) return { items, next: null };
    if (items.length >= MAX_PART_MESSAGES || chars >= MAX_PART_CHARS) return { items, next: after! };
  }
}

type Base = Awaited<ReturnType<typeof readBase>>;
type Messages = Awaited<ReturnType<typeof readMessages>>["items"];

async function finish(day: string, manifest: { parts: number; skipped?: boolean }) {
  const body = new TextEncoder().encode(JSON.stringify(manifest));
  await putObject(manifestKey(day), body, "application/json");
}

// One part per call, so a large mailbox never hits the time limit of the site.
export async function backupStep(day: string, cursor: Cursor): Promise<{ next: Cursor }> {
  if (!cursor) {
    const { _sum } = await db().message.aggregate({ _sum: { sizeBytes: true } });
    const isSunday = new Date(day).getUTCDay() === 0;
    if ((_sum.sizeBytes ?? 0) > DAILY_LIMIT_BYTES && !isSunday) {
      await finish(day, { parts: 0, skipped: true });
      return { next: null };
    }
    await writePart(day, 0, await readBase());
  }
  const part = cursor?.part ?? 1;
  const { items, next } = await readMessages(cursor?.after);
  await writePart(day, part, items);
  if (next) return { next: { part: part + 1, after: next } };

  await finish(day, { parts: part + 1 });
  const messages = await db().message.count();
  await db().backup.upsert({
    where: { day },
    create: { day, messages },
    update: { messages, finishedAt: new Date() },
  });
  return { next: null };
}

async function* readBackup(day: string) {
  const stored = await getObject(manifestKey(day));
  if (!stored) throw new Error(`There is no finished backup for ${day}.`);
  const manifest = JSON.parse(Buffer.from(stored).toString("utf8")) as { parts: number };
  if (!manifest.parts) throw new Error(`The backup of ${day} was skipped. Use a Sunday.`);
  for (let part = 1; part < manifest.parts; part++) yield await readPart<Messages>(day, part);
}

export async function checkBackup(day: string) {
  let messages = 0;
  for await (const items of readBackup(day)) messages += items.length;
  const base = await readPart<Base>(day, 0);
  return { ...Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v.length])), messages };
}

// Adds what is missing and never changes or removes what exists.
export async function restoreBackup(day: string) {
  const pages = readBackup(day);
  let page = await pages.next();
  const base = await readPart<Base>(day, 0);
  const options = { skipDuplicates: true };
  const restored = {
    admins: (await db().admin.createMany({ data: base.admins, ...options })).count,
    mailboxes: (await db().mailbox.createMany({ data: base.mailboxes, ...options })).count,
    blockedSenders: 0,
    accounts: 0,
    auditLogs: 0,
    messages: 0,
    attachments: 0,
  };
  const ids = <T extends { id: string }>(rows: T[]) => new Set(rows.map(({ id }) => id));
  const admins = ids(await db().admin.findMany({ select: { id: true } }));
  const mailboxes = ids(await db().mailbox.findMany({ select: { id: true } }));

  restored.blockedSenders = (
    await db().blockedSender.createMany({
      data: base.blockedSenders.filter(({ adminId }) => admins.has(adminId)),
      ...options,
    })
  ).count;
  restored.accounts = (
    await db().account.createMany({
      data: base.accounts
        .filter(({ adminId }) => admins.has(adminId))
        .map((row) => ({
          ...row,
          mailboxId: row.mailboxId && mailboxes.has(row.mailboxId) ? row.mailboxId : null,
        })),
      ...options,
    })
  ).count;
  restored.auditLogs = (
    await db().auditLog.createMany({
      data: base.auditLogs.map((row) => ({
        ...row,
        adminId: row.adminId && admins.has(row.adminId) ? row.adminId : null,
        meta: row.meta ?? Prisma.DbNull,
      })),
      ...options,
    })
  ).count;

  for (; !page.done; page = await pages.next()) {
    const rows = page.value.filter(({ mailboxId }) => mailboxes.has(mailboxId));
    for (let i = 0; i < rows.length; i += PAGE) {
      const chunk = rows.slice(i, i + PAGE);
      const messages = await db().message.createManyAndReturn({
        data: chunk.map(({ attachments: _, ...message }) => message),
        select: { id: true },
        ...options,
      });
      const added = ids(messages);
      const attachments = chunk
        .filter(({ id }) => added.has(id))
        .flatMap((message) => message.attachments);
      restored.messages += messages.length;
      restored.attachments += (
        await db().attachment.createMany({ data: attachments, ...options })
      ).count;
    }
  }
  return restored;
}
