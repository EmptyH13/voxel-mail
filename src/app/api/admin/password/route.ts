import { z } from "zod";
import { deviceCookie } from "@/lib/admin-config";
import { adminRoute, HttpError } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { confirmPassword } from "@/lib/confirm-password";
import { db } from "@/lib/db";
import { issueDevice } from "@/lib/known-device";
import { hashPassword } from "@/lib/password";

const schema = z.object({
  current: z.string().min(1).max(256),
  next: z.string().min(12).max(256),
});

export const POST = adminRoute(schema, async ({ input, adminId, sessionId, ip }) => {
  await confirmPassword(adminId, input.current);
  if (input.next === input.current) {
    throw new HttpError(400, "The new password must be different.");
  }
  const updated = await db().admin.update({
    where: { id: adminId },
    data: { passwordHash: await hashPassword(input.next) },
  });
  await db().session.deleteMany({ where: { adminId, id: { not: sessionId } } });
  await audit({ action: "password_change", adminId, ip });
  return Response.json(
    { ok: true },
    { headers: { "set-cookie": deviceCookie(issueDevice(updated)), "cache-control": "no-store" } },
  );
});
