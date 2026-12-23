import "server-only";
import { decrypt, encrypt } from "./crypto";
import { db } from "./db";
import { matchTotp } from "./totp";

const context = (adminId: string) => `admin:${adminId}:totp`;

export const sealSecret = (adminId: string, secret: string) => encrypt(secret, context(adminId));

// Each code works once, even if two requests arrive together.
export async function redeemCode(
  admin: { id: string; totpSecretEnc: string | null },
  code: string,
): Promise<boolean> {
  if (!admin.totpSecretEnc) return false;
  const step = matchTotp(decrypt(admin.totpSecretEnc, context(admin.id)), code.replace(/\s/g, ""));
  if (step === null) return false;
  const { count } = await db().admin.updateMany({
    where: { id: admin.id, OR: [{ lastTotpStep: null }, { lastTotpStep: { lt: step } }] },
    data: { lastTotpStep: step },
  });
  return count === 1;
}
