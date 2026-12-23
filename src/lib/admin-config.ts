export const ADMIN_INTERNAL_SEGMENT = "admin-ui";
export const ADMIN_PATH_PATTERN = /^[a-z0-9][a-z0-9-]{6,62}[a-z0-9]$/;

const secure = process.env.NODE_ENV === "production";

export const SESSION_COOKIE = secure ? "__Host-session" : "session";
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
export const SESSION_IDLE_SECONDS = 30 * 60;

export function sessionCookie(token: string, maxAge = SESSION_MAX_AGE_SECONDS): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
