import "server-only";
import { HttpError } from "./admin-route";
import { db } from "./db";
import { verifyPassword } from "./password";
import { allow, reset } from "./ratelimit";

// Sensitive actions ask for the password again, so a stolen session is not enough.
export async function confirmPassword(adminId: string, password: string) {
  const key = `password:${adminId}`;
  if (!(await allow(key, 5, 15 * 60))) {
    throw new HttpError(429, "Too many attempts. Wait 15 minutes.");
  }
  const admin = await db().admin.findUniqueOrThrow({ where: { id: adminId } });
  if (!(await verifyPassword(admin.passwordHash, password))) {
    throw new HttpError(400, "The current password is wrong.");
  }
  await reset(key);
  return admin;
}
