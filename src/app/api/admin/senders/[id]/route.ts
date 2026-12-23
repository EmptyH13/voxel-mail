import { adminRoute, emptySchema, notFound } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";

export const DELETE = adminRoute(emptySchema, async ({ id, adminId, ip }) => {
  const blocked = await db().blockedSender.findFirst({ where: { id, adminId } });
  if (!blocked) throw notFound();
  await db().blockedSender.deleteMany({ where: { id } });
  await audit({ action: "sender_unblock", adminId, ip, meta: { sender: blocked.pattern } });
});
