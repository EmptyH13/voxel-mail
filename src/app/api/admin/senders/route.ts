import { z } from "zod";
import { adminRoute, emptySchema } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { senderSchema } from "@/lib/blocked-senders";
import { db } from "@/lib/db";

export const GET = adminRoute(emptySchema, async ({ adminId }) => ({
  items: await db().blockedSender.findMany({
    where: { adminId },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: { id: true, pattern: true, createdAt: true },
  }),
}));

export const POST = adminRoute(
  z.object({ sender: senderSchema }),
  async ({ input: { sender: pattern }, adminId, ip }) => {
    const { count } = await db().blockedSender.createMany({
      data: { adminId, pattern },
      skipDuplicates: true,
    });
    if (count) await audit({ action: "sender_block", adminId, ip, meta: { sender: pattern } });
    return { pattern };
  },
);
