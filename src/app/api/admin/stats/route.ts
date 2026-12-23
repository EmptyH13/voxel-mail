import { z } from "zod";
import { adminRoute } from "@/lib/admin-route";
import { db } from "@/lib/db";

const R2_FREE_BYTES = 10_000_000_000;

export const GET = adminRoute(z.object({ since: z.iso.datetime() }), async ({ input, adminId }) => {
  const [activeMailboxes, mailboxes, today, messages, accounts, storage] = await Promise.all([
    db().mailbox.count({ where: { adminId, active: true } }),
    db().mailbox.count({ where: { adminId } }),
    db().message.count({
      where: { mailbox: { adminId }, receivedAt: { gte: new Date(input.since) } },
    }),
    db().message.count({ where: { mailbox: { adminId } } }),
    db().account.count({ where: { adminId } }),
    // The R2 limit is shared by the whole site.
    db().attachment.aggregate({ where: { status: "STORED" }, _sum: { sizeBytes: true } }),
  ]);
  return {
    activeMailboxes,
    mailboxes,
    today,
    messages,
    accounts,
    storageBytes: storage._sum.sizeBytes ?? 0,
    storageLimitBytes: R2_FREE_BYTES,
  };
});
