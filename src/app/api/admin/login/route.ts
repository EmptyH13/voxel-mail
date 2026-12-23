import { sessionCookie } from "@/lib/admin-config";
import { assertSameOrigin, HttpError, readInput, respond } from "@/lib/admin-route";
import { clientIp } from "@/lib/ip";
import { login, loginSchema } from "@/lib/login";
import { allow } from "@/lib/ratelimit";

export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    const ip = clientIp(request.headers);
    if (!(await allow(`login:${ip}`, 15, 15 * 60))) {
      throw new HttpError(429, "Too many attempts. Wait 15 minutes.");
    }
    const input = await readInput(request, loginSchema);
    const token = await login(input, ip, request.headers.get("user-agent"));
    if (!token) {
      throw new HttpError(401, "Wrong details, or the account is temporarily locked.");
    }
    return Response.json(
      { ok: true },
      { headers: { "set-cookie": sessionCookie(token), "cache-control": "no-store" } },
    );
  });
}
