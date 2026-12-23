import { z } from "zod";
import { adminRoute } from "@/lib/admin-route";
import { db } from "@/lib/db";

const R2_FREE_BYTES = 10_000_000_000;

export const GET = adminRoute(z.object({ since: z.iso.datetime() }), async ({ input, adminId, owner }) => {
  const [latest, previous] = await db().auditLog.findMany({
    where: { adminId, action: "login" },
    orderBy: { createdAt: "desc" },
    take: 2,
    select: { createdAt: true, ip: true },
  });
  const failed = previous && {
    createdAt: { gt: previous.createdAt },
    action: "login_failed",
    OR: [{ adminId }, { adminId: null }],
  };
  const [failures, lastFailure, withPassword, backup] = await Promise.all([
    failed ? db().auditLog.count({ where: failed }) : 0,
    failed
      ? db().auditLog.findFirst({
          where: failed,
          orderBy: { createdAt: "desc" },
          select: { ip: true, createdAt: true },
        })
      : null,
    // The network of the current visit is left out: a new device of the owner also has to ask for the code.
    previous
      ? db().auditLog.findFirst({
          where: {
            adminId,
            action: "login_no_code",
            createdAt: { gt: previous.createdAt },
            NOT: { ip: latest!.ip },
          },
          orderBy: { createdAt: "desc" },
          select: { ip: true, createdAt: true },
        })
      : null,
    owner ? db().backup.findFirst({ orderBy: { day: "desc" } }) : null,
  ]);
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
    failedSignIns: lastFailure && { count: failures, ...lastFailure },
    passwordKnown: withPassword,
    lastBackup: backup?.finishedAt ?? null,
  };
});
