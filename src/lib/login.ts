import "server-only";
import { z } from "zod";
import { audit } from "./audit";
import { db } from "./db";
import { verifyPassword } from "./password";
import { createSession } from "./session";

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60_000;

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(256),
});

export async function login(
  input: z.infer<typeof loginSchema>,
  ip: string,
  userAgent: string | null,
): Promise<string | null> {
  const admin = await db().admin.findUnique({ where: { username: input.username } });
  const now = new Date();

  if (!admin || (admin.lockedUntil && admin.lockedUntil > now)) {
    await verifyPassword(undefined, input.password);
    await audit({ action: "login_failed", adminId: admin?.id, ip });
    return null;
  }

  // The attempt is counted before checking, so parallel requests cannot dodge the limit.
  const { failedAttempts } = await db().admin.update({
    where: { id: admin.id },
    data: { failedAttempts: { increment: 1 } },
    select: { failedAttempts: true },
  });
  const passwordOk =
    (await verifyPassword(admin.passwordHash, input.password)) && failedAttempts <= MAX_ATTEMPTS;

  if (passwordOk) {
    await db().admin.update({
      where: { id: admin.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    const token = await createSession(admin.id, ip, userAgent);
    await audit({ action: "login", adminId: admin.id, ip });
    return token;
  }

  if (failedAttempts >= MAX_ATTEMPTS) {
    await db().admin.update({
      where: { id: admin.id },
      data: { failedAttempts: 0, lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    await audit({ action: "login_locked", adminId: admin.id, ip });
  } else {
    await audit({ action: "login_failed", adminId: admin.id, ip });
  }
  return null;
}
