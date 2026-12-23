import { sessionCookie } from "@/lib/admin-config";
import { adminRoute, emptySchema } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";

export const POST = adminRoute(emptySchema, async ({ sessionId, adminId, ip }) => {
  await db().session.deleteMany({ where: { id: sessionId } });
  await audit({ action: "logout", adminId, ip });
  return Response.json({ ok: true }, { headers: { "set-cookie": sessionCookie("", 0) } });
});
