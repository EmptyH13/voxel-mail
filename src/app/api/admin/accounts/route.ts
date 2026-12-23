import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import {
  accountInclude,
  assertMailbox,
  createAccountSchema,
  makeMailboxPrivate,
  secretData,
  toAccountDto,
} from "@/lib/accounts";
import { adminRoute, pageSchema, querySchema } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";

const PAGE_SIZE = 24;
const listSchema = z.object({
  q: querySchema,
  page: pageSchema,
  platform: z.string().max(80).optional(),
  order: z.enum(["desc", "asc"]).default("desc"),
});

export const GET = adminRoute(listSchema, async ({ input, adminId }) => {
  const { q, page, platform, order } = input;
  const contains = { contains: q, mode: "insensitive" as const };
  const where: Prisma.AccountWhereInput = {
    adminId,
    platform,
    ...(q && { OR: [{ platform: contains }, { mail: contains }, { notes: contains }] }),
  };
  const [total, items, platforms] = await Promise.all([
    db().account.count({ where }),
    db().account.findMany({
      where,
      orderBy: { publishedAt: order },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: accountInclude,
    }),
    db().account.findMany({
      where: { adminId },
      distinct: ["platform"],
      orderBy: { platform: "asc" },
      select: { platform: true },
    }),
  ]);
  return {
    total,
    pageSize: PAGE_SIZE,
    platforms: platforms.map((p) => p.platform),
    items: items.map(toAccountDto),
  };
});

export const POST = adminRoute(createAccountSchema, async ({ input, adminId, ip }) => {
  await assertMailbox(input.mailboxId, adminId);
  const id = randomUUID();
  await db().account.create({
    data: {
      id,
      adminId,
      platform: input.platform,
      mail: input.mail,
      notes: input.notes || null,
      mailboxId: input.mailboxId ?? null,
      ...secretData(id, input),
    },
  });
  await audit({
    action: "account_create",
    adminId,
    ip,
    targetType: "account",
    targetId: id,
    meta: { platform: input.platform },
  });
  if (input.mailboxId && input.makePrivate) await makeMailboxPrivate(input.mailboxId, adminId, ip);
  return { id };
});
