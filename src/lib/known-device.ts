import "server-only";
import { createHmac, hkdfSync, randomUUID, timingSafeEqual } from "node:crypto";
import { DEVICE_MAX_AGE_SECONDS } from "./admin-config";
import { env } from "./env";

interface Owner {
  id: string;
  passwordHash: string;
  totpEnabledAt: Date | null;
}

// Changing the password or turning on two-step sign-in changes the signature and forgets every device.
function sign(owner: Owner, deviceId: string, expires: string) {
  const key = hkdfSync("sha256", Buffer.from(env().ENCRYPTION_KEY, "hex"), "", "known-device", 32);
  const twoStep = owner.totpEnabledAt ? [String(owner.totpEnabledAt.getTime())] : [];
  return createHmac("sha256", Buffer.from(key))
    .update([owner.id, owner.passwordHash, deviceId, expires, ...twoStep].join("\n"))
    .digest("base64url");
}

export function issueDevice(owner: Owner, deviceId: string = randomUUID()): string {
  const expires = String(Date.now() + DEVICE_MAX_AGE_SECONDS * 1000);
  return [deviceId, expires, sign(owner, deviceId, expires)].join(".");
}

export function readDevice(owner: Owner, token: string | null): string | null {
  const [deviceId, expires, signature] = token?.split(".") ?? [];
  if (!deviceId || !expires || !signature || !(Number(expires) > Date.now())) return null;
  const expected = Buffer.from(sign(owner, deviceId, expires));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received)
    ? deviceId
    : null;
}
