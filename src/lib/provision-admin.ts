import "server-only";
import { randomUUID } from "node:crypto";
import { audit } from "./audit";
import { encrypt } from "./crypto";
import { db } from "./db";
import { totpContext } from "./login";
import { hashPassword } from "./password";

export async function provisionAdmin(input: {
  username: string;
  password: string;
  totpSecret: string;
  totpStep: number;
}) {
  const existing = await db().admin.findUnique({ where: { username: input.username } });
  const id = existing?.id ?? randomUUID();
  const data = {
    passwordHash: await hashPassword(input.password),
    totpSecretEnc: encrypt(input.totpSecret, totpContext(id)),
    totpEnabledAt: new Date(),
    lastTotpStep: input.totpStep,
    failedAttempts: 0,
    lockedUntil: null,
  };
  await db().admin.upsert({
    where: { id },
    create: { id, username: input.username, ...data },
    update: data,
  });
  await db().session.deleteMany({ where: { adminId: id } });
  await audit({ action: "admin_provisioned", adminId: id, ip: "cli" });
}
