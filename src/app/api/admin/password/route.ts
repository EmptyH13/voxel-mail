import { z } from "zod";
import { deviceCookie } from "@/lib/admin-config";
import { adminRoute, HttpError } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { issueDevice } from "@/lib/known-device";
import { hashPassword, verifyPassword } from "@/lib/password";
import { allow, reset } from "@/lib/ratelimit";

const schema = z.object({
  current: z.string().min(1).max(256),
  next: z.string().min(12).max(256),
});

export const POST = adminRoute(schema, async ({ input, adminId, sessionId, ip }) => {
  const key = `password:${adminId}`;
  if (!(await allow(key, 5, 15 * 60))) {
    throw new HttpError(429, "Too many attempts. Wait 15 minutes.");
  }
  const admin = await db().admin.findUniqueOrThrow({ where: { id: adminId } });
  if (!(await verifyPassword(admin.passwordHash, input.current))) {
    throw new HttpError(400, "The current password is wrong.");
  }
  if (input.next === input.current) {
    throw new HttpError(400, "The new password must be different.");
  }
  const updated = await db().admin.update({
    where: { id: adminId },
    data: { passwordHash: await hashPassword(input.next) },
  });
  await db().session.deleteMany({ where: { adminId, id: { not: sessionId } } });
  await reset(key);
  await audit({ action: "password_change", adminId, ip });
  return Response.json(
    { ok: true },
    { headers: { "set-cookie": deviceCookie(issueDevice(updated)), "cache-control": "no-store" } },
  );
});
