import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_INTERNAL_SEGMENT, ADMIN_PATH_PATTERN, SESSION_COOKIE } from "@/lib/admin-config";
import { contentSecurityPolicy } from "@/lib/csp";
import { pickLocale } from "@/lib/i18n";

const isWithin = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

function harden(response: NextResponse) {
  response.headers.set("x-robots-tag", "noindex, nofollow");
  response.headers.set("cache-control", "no-store");
  response.headers.set("referrer-policy", "no-referrer");
  return response;
}

// First barrier. Every page and endpoint also checks the session against the database.
function route(request: NextRequest, headers: Headers) {
  const { pathname } = request.nextUrl;
  const init = { request: { headers } };
  const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  if (isWithin(pathname, "/api/admin")) {
    if (hasCookie || pathname === "/api/admin/login") return harden(NextResponse.next(init));
    return harden(NextResponse.json({ error: "Your session has expired." }, { status: 401 }));
  }

  const internal = `/${ADMIN_INTERNAL_SEGMENT}`;
  if (isWithin(pathname, internal)) {
    return NextResponse.rewrite(new URL("/not-found/route", request.url), init);
  }

  const adminPath = process.env.ADMIN_PATH ?? "";
  const base = `/${adminPath}`;
  if (!ADMIN_PATH_PATTERN.test(adminPath) || !isWithin(pathname, base)) {
    return NextResponse.next(init);
  }

  headers.set("x-locale", "en");
  if (!hasCookie && pathname !== `${base}/login`) {
    return harden(NextResponse.redirect(new URL(`${base}/login`, request.url)));
  }
  const target = request.nextUrl.clone();
  target.pathname = internal + pathname.slice(base.length);
  return harden(NextResponse.rewrite(target, init));
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  // Next reads the nonce from this request header and adds it to its own scripts.
  headers.set("content-security-policy", policy);
  headers.set("x-locale", pickLocale(request.headers.get("accept-language")));
  const response = route(request, headers);
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
