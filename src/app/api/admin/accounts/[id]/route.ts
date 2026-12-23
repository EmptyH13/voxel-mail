import {
  assertMailbox,
  makeMailboxPrivate,
  secretData,
  updateAccountSchema,
} from "@/lib/accounts";
import { adminRoute, emptySchema, notFound } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";

async function requireAccount(id: string, adminId: string) {
  const account = await db().account.findFirst({
    where: { id, adminId },
    select: { platform: true },
  });
  if (!account) throw notFound();
  return account;
}

export const PATCH = adminRoute(updateAccountSchema, async ({ id, input, adminId, ip }) => {
  const { platform } = await requireAccount(id, adminId);
  await assertMailbox(input.mailboxId, adminId);
  await db().account.update({
    where: { id },
    data: {
      platform: input.platform,
      mail: input.mail,
      notes: input.notes === undefined ? undefined : input.notes || null,
      mailboxId: input.mailboxId,
      ...secretData(id, input),
      editedAt: new Date(),
    },
  });
  await audit({
    action: "account_update",
    adminId,
    ip,
    targetType: "account",
    targetId: id,
    meta: { platform: input.platform ?? platform },
  });
  if (input.mailboxId && input.makePrivate) await makeMailboxPrivate(input.mailboxId, adminId, ip);
});

export const DELETE = adminRoute(emptySchema, async ({ id, adminId, ip }) => {
  const { platform } = await requireAccount(id, adminId);
  await db().account.deleteMany({ where: { id } });
  await audit({
    action: "account_delete",
    adminId,
    ip,
    targetType: "account",
    targetId: id,
    meta: { platform },
  });
});
