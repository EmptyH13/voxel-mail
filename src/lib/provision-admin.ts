import "server-only";
import { randomUUID } from "node:crypto";
import { audit } from "./audit";
import { db } from "./db";
import { hashPassword } from "./password";

export async function provisionAdmin(input: { username: string; password: string }) {
  const existing = await db().admin.findUnique({ where: { username: input.username } });
  const id = existing?.id ?? randomUUID();
  const data = {
    passwordHash: await hashPassword(input.password),
    failedAttempts: 0,
    lockedUntil: null,
    lockCount: 0,
  };
  await db().admin.upsert({
    where: { id },
    create: { id, username: input.username, ...data },
    update: data,
  });
  await db().session.deleteMany({ where: { adminId: id } });
  await audit({ action: "admin_provisioned", adminId: id, ip: "cli" });
}
