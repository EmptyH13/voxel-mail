import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const REPLAY_WINDOW_SECONDS = 5 * 60;

export function signRequest(secret: string, timestamp: string, path: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${path}.${body}`).digest("hex");
}

export function verifyRequest(input: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  path: string;
  body: string;
  now?: number;
}): boolean {
  const { secret, timestamp, signature, path, body, now = Date.now() } = input;
  if (!timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  if (!signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > REPLAY_WINDOW_SECONDS) return false;
  const expected = signRequest(secret, timestamp, path, body);
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signature, "hex"));
}
