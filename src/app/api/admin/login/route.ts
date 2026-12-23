import { DEVICE_COOKIE, deviceCookie, sessionCookie } from "@/lib/admin-config";
import { assertSameOrigin, HttpError, readInput, respond } from "@/lib/admin-route";
import { clientIp, ipKey } from "@/lib/ip";
import { login, loginSchema } from "@/lib/login";
import { allow } from "@/lib/ratelimit";
import { readCookie } from "@/lib/session";

export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    const ip = clientIp(request.headers);
    if (!(await allow(`login:${ipKey(ip)}`, 15, 15 * 60))) {
      throw new HttpError(429, "Too many attempts. Wait 15 minutes.");
    }
    const result = await login(await readInput(request, loginSchema), {
      ip,
      userAgent: request.headers.get("user-agent"),
      device: readCookie(request.headers, DEVICE_COOKIE),
    });
    if (result === "challenge" || result === "code") throw new HttpError(403, result);
    if (result === "wrong") {
      throw new HttpError(401, "Wrong details, or the account is temporarily locked.");
    }
    const headers = new Headers({ "cache-control": "no-store" });
    headers.append("set-cookie", sessionCookie(result.session));
    headers.append("set-cookie", deviceCookie(result.device));
    return Response.json({ ok: true }, { headers });
  });
}
