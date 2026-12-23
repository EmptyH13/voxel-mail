import { z } from "zod";
import { SECRET_COLUMNS, secretContext } from "@/lib/accounts";
import { adminRoute, notFound } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { decrypt } from "@/lib/crypto";
import { db } from "@/lib/db";

const schema = z.object({
  field: z.enum(["password", "keyRecovery", "securityMail"]),
  via: z.enum(["show", "copy"]),
});

export const POST = adminRoute(schema, async ({ id, input: { field, via }, adminId, ip }) => {
  const account = await db().account.findFirst({ where: { id, adminId } });
  const stored = account?.[SECRET_COLUMNS[field]];
  if (!account || !stored) throw notFound();
  const value = decrypt(stored, secretContext(id, field));
  // Logged before returning the value: if logging fails, nothing is revealed.
  await audit({
    action: "account_reveal",
    adminId,
    ip,
    targetType: "account",
    targetId: id,
    meta: { platform: account.platform, field, via },
  });
  return { value };
});
