import "server-only";
import { env } from "./env";

export async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret: env().TURNSTILE_SECRET_KEY, response: token, remoteip: ip }),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch (error) {
    console.error("Turnstile did not respond", String(error));
    return false;
  }
}
