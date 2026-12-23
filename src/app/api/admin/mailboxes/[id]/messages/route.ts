import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { adminRoute, notFound, pageSchema, querySchema } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { deleteMessages } from "@/lib/mail-delete";

export const maxDuration = 60;
const PAGE_SIZE = 30;

export const GET = adminRoute(
  z.object({ q: querySchema, page: pageSchema }),
  async ({ id, adminId, input: { q, page } }) => {
    const contains = { contains: q, mode: "insensitive" as const };
    const where: Prisma.MessageWhereInput = {
      mailbox: { id, adminId },
      ...(q && { OR: [{ subject: contains }, { fromAddress: contains }, { fromName: contains }] }),
    };
    const [total, items] = await Promise.all([
      db().message.count({ where }),
      db().message.findMany({
        where,
        orderBy: { receivedAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          fromAddress: true,
          fromName: true,
          subject: true,
          receivedAt: true,
          _count: { select: { attachments: true } },
        },
      }),
    ]);
    return {
      total,
      pageSize: PAGE_SIZE,
      items: items.map(({ _count, ...item }) => ({ ...item, attachments: _count.attachments })),
    };
  },
);

const deleteSchema = z.union([
  z.object({ ids: z.array(z.uuid()).min(1).max(500) }),
  z.object({ all: z.literal(true) }),
]);

export const DELETE = adminRoute(deleteSchema, async ({ id, input, adminId, ip }) => {
  const mailbox = await db().mailbox.findFirst({ where: { id, adminId } });
  if (!mailbox) throw notFound();
  const all = "all" in input;
  const deleted = await deleteMessages({
    mailboxId: id,
    ...(all ? { receivedAt: { lte: new Date() } } : { id: { in: input.ids } }),
  });
  await audit({
    action: all ? "mailbox_empty" : "messages_delete",
    adminId,
    ip,
    targetType: "mailbox",
    targetId: id,
    meta: { address: `${mailbox.localPart}@${mailbox.domain}`, messages: deleted },
  });
  return { deleted };
});
