import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { localPartSchema } from "@/lib/address";
import { adminRoute, HttpError, pageSchema, querySchema } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

const PAGE_SIZE = 30;
const visibility = z.enum(["PUBLIC", "PRIVATE"]);

const listSchema = z.object({
  q: querySchema,
  page: pageSchema,
  visibility: visibility.optional(),
  active: z.stringbool().optional(),
});

export const GET = adminRoute(listSchema, async ({ input, adminId }) => {
  const where: Prisma.MailboxWhereInput = {
    adminId,
    localPart: { contains: input.q.toLowerCase().split("@")[0] },
    visibility: input.visibility,
    active: input.active,
  };
  const [total, items] = await Promise.all([
    db().mailbox.count({ where }),
    db().mailbox.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { _count: { select: { messages: true, accounts: true } } },
    }),
  ]);
  return {
    total,
    pageSize: PAGE_SIZE,
    items: items.map((m) => ({
      id: m.id,
      address: `${m.localPart}@${m.domain}`,
      visibility: m.visibility,
      active: m.active,
      createdAt: m.createdAt,
      messages: m._count.messages,
      accounts: m._count.accounts,
    })),
  };
});

const createSchema = z.object({ alias: localPartSchema, visibility });

export const POST = adminRoute(createSchema, async ({ input, adminId, ip }) => {
  const domain = env().MAIL_DOMAIN;
  try {
    const mailbox = await db().mailbox.create({
      data: { adminId, localPart: input.alias, domain, visibility: input.visibility },
    });
    const address = `${mailbox.localPart}@${domain}`;
    await audit({
      action: "mailbox_create",
      adminId,
      ip,
      targetType: "mailbox",
      targetId: mailbox.id,
      meta: { address, visibility: mailbox.visibility },
    });
    return { id: mailbox.id, address };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new HttpError(409, "That address already exists.");
    }
    throw error;
  }
});
