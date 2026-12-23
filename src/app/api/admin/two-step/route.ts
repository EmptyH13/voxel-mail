import QRCode from "qrcode";
import { z } from "zod";
import { deviceCookie } from "@/lib/admin-config";
import { adminRoute, emptySchema, HttpError } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { confirmPassword } from "@/lib/confirm-password";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { issueDevice } from "@/lib/known-device";
import { allow, reset } from "@/lib/ratelimit";
import { generateTotpSecret, totpUri } from "@/lib/totp";
import { redeemCode, sealSecret } from "@/lib/two-step";

export const GET = adminRoute(emptySchema, async ({ adminId }) => {
  const { totpEnabledAt } = await db().admin.findUniqueOrThrow({ where: { id: adminId } });
  return { enabledAt: totpEnabledAt };
});

const current = z.string().min(1).max(256);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), current }),
  z.object({ action: z.literal("enable"), code: z.string().max(20) }),
  z.object({ action: z.literal("disable"), current }),
]);

export const POST = adminRoute(schema, async ({ input, adminId, sessionId, ip }) => {
  if (input.action === "start") {
    const admin = await confirmPassword(adminId, input.current);
    if (admin.totpEnabledAt) throw new HttpError(409, "Two-step sign-in is already on.");
    const secret = generateTotpSecret();
    await db().admin.update({
      where: { id: adminId },
      data: { totpSecretEnc: sealSecret(adminId, secret), lastTotpStep: null },
    });
    const uri = totpUri(secret, admin.username, `Mail ${env().MAIL_DOMAIN}`);
    return { secret, qr: await QRCode.toDataURL(uri, { margin: 2, width: 240 }) };
  }

  if (input.action === "enable") {
    const key = `two-step:${adminId}`;
    if (!(await allow(key, 10, 15 * 60))) {
      throw new HttpError(429, "Too many attempts. Wait 15 minutes.");
    }
    const admin = await db().admin.findUniqueOrThrow({ where: { id: adminId } });
    if (admin.totpEnabledAt) throw new HttpError(409, "Two-step sign-in is already on.");
    if (!(await redeemCode(admin, input.code))) {
      throw new HttpError(400, "Wrong code. Check that the clock of your phone is right.");
    }
    await reset(key);
    const updated = await db().admin.update({
      where: { id: adminId },
      data: { totpEnabledAt: new Date() },
    });
    await db().session.deleteMany({ where: { adminId, id: { not: sessionId } } });
    await audit({ action: "two_step_on", adminId, ip });
    return Response.json(
      { ok: true },
      { headers: { "set-cookie": deviceCookie(issueDevice(updated)), "cache-control": "no-store" } },
    );
  }

  await confirmPassword(adminId, input.current);
  const updated = await db().admin.update({
    where: { id: adminId },
    data: { totpEnabledAt: null, totpSecretEnc: null, lastTotpStep: null },
  });
  await audit({ action: "two_step_off", adminId, ip });
  return Response.json(
    { ok: true },
    { headers: { "set-cookie": deviceCookie(issueDevice(updated)), "cache-control": "no-store" } },
  );
});
