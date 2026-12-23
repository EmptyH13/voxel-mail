import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { deleteObjects } from "./r2";

const CHUNK = 200;

// In batches and R2 first: if something fails halfway, repeating the action finishes the job.
export async function deleteMessages(where: Prisma.MessageWhereInput): Promise<number> {
  let deleted = 0;
  for (;;) {
    const batch = await db().message.findMany({
      where,
      take: CHUNK,
      select: { id: true, attachments: { select: { r2Key: true } } },
    });
    if (!batch.length) return deleted;
    await deleteObjects(
      batch.flatMap((message) => message.attachments.flatMap(({ r2Key }) => r2Key ?? [])),
    );
    const { count } = await db().message.deleteMany({
      where: { id: { in: batch.map(({ id }) => id) } },
    });
    deleted += count;
  }
}

export async function deleteMailbox(id: string): Promise<number> {
  await db().mailbox.updateMany({ where: { id }, data: { active: false } });
  let deleted = 0;
  for (;;) {
    deleted += await deleteMessages({ mailboxId: id });
    // Only deleted if no other email arrived in the meantime.
    await db().mailbox.deleteMany({ where: { id, messages: { none: {} } } });
    if (!(await db().mailbox.findUnique({ where: { id }, select: { id: true } }))) return deleted;
  }
}
