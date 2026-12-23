import { z } from "zod";
import { adminRoute, HttpError, notFound } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { confirmPassword } from "@/lib/confirm-password";
import { db } from "@/lib/db";
import { deleteMailbox } from "@/lib/mail-delete";

export const maxDuration = 60;
const schema = z.object({ current: z.string().min(1).max(256) });

export const DELETE = adminRoute(schema, async ({ id, input, owner, adminId, ip }) => {
  if (!owner) throw notFound();
  await confirmPassword(adminId, input.current);
  if (id === adminId) throw new HttpError(400, "You cannot delete yourself.");
  const admin = await db().admin.findUnique({
    where: { id },
    include: { mailboxes: { select: { id: true } } },
  });
  if (!admin) throw notFound();
  await db().session.deleteMany({ where: { adminId: id } });
  for (const mailbox of admin.mailboxes) await deleteMailbox(mailbox.id);
  await db().account.deleteMany({ where: { adminId: id } });
  await db().auditLog.deleteMany({ where: { adminId: id } });
  await db().admin.delete({ where: { id } });
  await audit({ action: "admin_delete", adminId, ip, meta: { username: admin.username } });
});
