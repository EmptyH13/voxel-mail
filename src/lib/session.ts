import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { SESSION_COOKIE, SESSION_IDLE_SECONDS, SESSION_MAX_AGE_SECONDS } from "./admin-config";
import { db } from "./db";

const TOUCH_INTERVAL_MS = 60_000;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function readCookie(headers: Headers, wanted: string): string | null {
  for (const part of headers.get("cookie")?.split(";") ?? []) {
    const [name, value] = part.trim().split("=");
    if (name === wanted && value) return value;
  }
  return null;
}

export const readSessionToken = (headers: Headers) => readCookie(headers, SESSION_COOKIE);

export async function createSession(adminId: string, ip: string, userAgent: string | null) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await db().session.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
  await db().session.create({
    data: {
      adminId,
      ip,
      userAgent: userAgent?.slice(0, 300) ?? null,
      tokenHash: hashToken(token),
      expiresAt: new Date(now + SESSION_MAX_AGE_SECONDS * 1000),
    },
  });
  return token;
}

export async function findSession(token: string | null | undefined, touch = true) {
  if (!token) return null;
  const session = await db().session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { admin: { select: { id: true, username: true, owner: true } } },
  });
  if (!session) return null;
  const now = Date.now();
  const idle = now - session.lastSeenAt.getTime();
  if (session.expiresAt.getTime() <= now || idle > SESSION_IDLE_SECONDS * 1000) {
    await db().session.deleteMany({ where: { id: session.id } });
    return null;
  }
  if (touch && idle > TOUCH_INTERVAL_MS) {
    await db().session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
  }
  return { id: session.id, admin: session.admin };
}
