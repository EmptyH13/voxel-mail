import "server-only";
import { z } from "zod";
import { audit } from "./audit";
import { decrypt } from "./crypto";
import { db } from "./db";
import { verifyPassword } from "./password";
import { createSession } from "./session";
import { matchTotp } from "./totp";

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60_000;

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(256),
  code: z.string().transform((value) => value.replace(/\s/g, "")).pipe(z.string().max(10)),
});

export const totpContext = (adminId: string) => `admin:${adminId}:totp`;

export async function login(
  input: z.infer<typeof loginSchema>,
  ip: string,
  userAgent: string | null,
): Promise<string | null> {
  const admin = await db().admin.findUnique({ where: { username: input.username } });
  const now = new Date();
  const usable = admin?.totpEnabledAt && admin.totpSecretEnc ? admin : null;

  if (!usable || (usable.lockedUntil && usable.lockedUntil > now)) {
    await verifyPassword(undefined, input.password);
    await audit({ action: "login_failed", adminId: admin?.id, ip });
    return null;
  }

  // The attempt is counted before checking, so parallel requests cannot dodge the limit.
  const { failedAttempts } = await db().admin.update({
    where: { id: usable.id },
    data: { failedAttempts: { increment: 1 } },
    select: { failedAttempts: true },
  });
  const passwordOk =
    (await verifyPassword(usable.passwordHash, input.password)) && failedAttempts <= MAX_ATTEMPTS;
  const step = passwordOk
    ? matchTotp(decrypt(usable.totpSecretEnc!, totpContext(usable.id)), input.code)
    : null;

  if (step !== null) {
    // Each code works only once.
    const consumed = await db().admin.updateMany({
      where: {
        id: usable.id,
        OR: [{ lastTotpStep: null }, { lastTotpStep: { lt: step } }],
      },
      data: { lastTotpStep: step, failedAttempts: 0, lockedUntil: null },
    });
    if (consumed.count === 1) {
      const token = await createSession(usable.id, ip, userAgent);
      await audit({ action: "login", adminId: usable.id, ip });
      return token;
    }
  }

  if (failedAttempts >= MAX_ATTEMPTS) {
    await db().admin.update({
      where: { id: usable.id },
      data: { failedAttempts: 0, lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    await audit({ action: "login_locked", adminId: usable.id, ip });
  } else {
    await audit({ action: "login_failed", adminId: usable.id, ip });
  }
  return null;
}
