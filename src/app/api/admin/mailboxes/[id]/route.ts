import { z } from "zod";
import { adminRoute, emptySchema, notFound } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { deleteMailbox } from "@/lib/mail-delete";

export const maxDuration = 60;

async function requireMailbox(id: string, adminId: string) {
  const mailbox = await db().mailbox.findFirst({ where: { id, adminId } });
  if (!mailbox) throw notFound();
  return { ...mailbox, address: `${mailbox.localPart}@${mailbox.domain}` };
}

export const GET = adminRoute(emptySchema, async ({ id, adminId }) => {
  const { address, visibility, active } = await requireMailbox(id, adminId);
  return { id, address, visibility, active };
});

const updateSchema = z
  .object({ visibility: z.enum(["PUBLIC", "PRIVATE"]), active: z.boolean() })
  .partial()
  .refine((value) => Object.values(value).some((v) => v !== undefined));

export const PATCH = adminRoute(updateSchema, async ({ id, input, adminId, ip }) => {
  const { address } = await requireMailbox(id, adminId);
  await db().mailbox.update({ where: { id }, data: input });
  await audit({
    action: "mailbox_update",
    adminId,
    ip,
    targetType: "mailbox",
    targetId: id,
    meta: { address, ...input },
  });
});

export const DELETE = adminRoute(emptySchema, async ({ id, adminId, ip }) => {
  const { address } = await requireMailbox(id, adminId);
  const messages = await deleteMailbox(id);
  await audit({
    action: "mailbox_delete",
    adminId,
    ip,
    targetType: "mailbox",
    targetId: id,
    meta: { address, messages },
  });
});
