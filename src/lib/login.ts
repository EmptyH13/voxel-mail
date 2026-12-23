import "server-only";
import { z } from "zod";
import type { Admin } from "@/generated/prisma/client";
import { audit } from "./audit";
import { db } from "./db";
import { ipKey } from "./ip";
import { issueDevice, readDevice } from "./known-device";
import { verifyPassword } from "./password";
import { allow, reset, used } from "./ratelimit";
import { createSession } from "./session";
import { verifyTurnstile } from "./turnstile";
import { redeemCode } from "./two-step";

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = [15, 60, 360];
const FORGET_LOCKS_MS = 24 * 60 * 60_000;
const DEVICE_ATTEMPTS = 10;
const FREE_FAILURES = 2;
const WINDOW_SECONDS = 15 * 60;

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(256),
  token: z.string().max(4096).optional(),
  code: z.string().max(20).optional(),
});

interface Visitor {
  ip: string;
  userAgent: string | null;
  device: string | null;
}

type Result = { session: string; device: string } | "wrong" | "challenge" | "code";

export async function login(
  input: z.infer<typeof loginSchema>,
  visitor: Visitor,
): Promise<Result> {
  const { ip } = visitor;
  const admin = await db().admin.findUnique({ where: { username: input.username } });
  const deviceId = admin && readDevice(admin, visitor.device);
  const failures = `login-failed:${ipKey(ip)}`;

  if (!deviceId && (await used(failures)) >= FREE_FAILURES) {
    if (!input.token || !(await verifyTurnstile(input.token, ip))) return "challenge";
  }

  // Known devices have their own limit, so strangers cannot lock the owner out.
  const accepted =
    admin &&
    (deviceId
      ? await checkKnownDevice(admin, deviceId, input.password)
      : await checkStranger(admin, input, ip));

  if (accepted === "code") return "code";
  if (!accepted) {
    if (!admin) await verifyPassword(undefined, input.password);
    await allow(failures, FREE_FAILURES, WINDOW_SECONDS);
    await audit({ action: "login_failed", adminId: admin?.id, ip });
    return "wrong";
  }

  await reset(failures);
  const session = await createSession(admin.id, ip, visitor.userAgent);
  await audit({
    action: "login",
    adminId: admin.id,
    ip,
    meta: { device: deviceId ? "known" : "new" },
  });
  return { session, device: issueDevice(admin, deviceId ?? undefined) };
}

async function checkKnownDevice(admin: Admin, deviceId: string, password: string) {
  const key = `device:${deviceId}`;
  const allowed = await allow(key, DEVICE_ATTEMPTS, WINDOW_SECONDS);
  const matches = await verifyPassword(allowed ? admin.passwordHash : undefined, password);
  if (!allowed || !matches) return false;
  await reset(key);
  return true;
}

async function checkStranger(
  admin: Admin,
  { password, code }: { password: string; code?: string },
  ip: string,
): Promise<boolean | "code"> {
  const now = Date.now();
  // Counted in the same query that checks the lock, so parallel requests cannot dodge the limit.
  const [attempt] = await db().admin.updateManyAndReturn({
    where: {
      id: admin.id,
      OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date(now) } }],
    },
    data: { failedAttempts: { increment: 1 } },
    select: { failedAttempts: true, lockCount: true, lockedUntil: true },
  });
  const allowed = attempt !== undefined && attempt.failedAttempts <= MAX_ATTEMPTS;
  const matches = await verifyPassword(allowed ? admin.passwordHash : undefined, password);

  const isLast = attempt?.failedAttempts === MAX_ATTEMPTS;
  const needsCode = admin.totpEnabledAt !== null;
  if (allowed && matches && (!needsCode || (code && (await redeemCode(admin, code))))) {
    await db().admin.update({
      where: { id: admin.id },
      data: { failedAttempts: 0, lockedUntil: null, lockCount: 0 },
    });
    return true;
  }

  // Someone else may know the password, so the panel warns about it.
  if (allowed && matches) {
    await audit({ action: "login_no_code", adminId: admin.id, ip });
    if (!code && !isLast) return "code";
  }

  if (attempt && isLast) {
    const recent = attempt.lockedUntil && now - attempt.lockedUntil.getTime() < FORGET_LOCKS_MS;
    const lockCount = recent ? attempt.lockCount : 0;
    const minutes = LOCK_MINUTES[Math.min(lockCount, LOCK_MINUTES.length - 1)]!;
    await db().admin.update({
      where: { id: admin.id },
      data: {
        failedAttempts: 0,
        lockCount: lockCount + 1,
        lockedUntil: new Date(now + minutes * 60_000),
      },
    });
    await audit({ action: "login_locked", adminId: admin.id, ip, meta: { minutes } });
  }
  return false;
}
