export const ADMIN_INTERNAL_SEGMENT = "admin-ui";
export const ADMIN_PATH_PATTERN = /^[a-z0-9][a-z0-9-]{6,62}[a-z0-9]$/;

const secure = process.env.NODE_ENV === "production";

export const SESSION_COOKIE = secure ? "__Host-session" : "session";
export const DEVICE_COOKIE = secure ? "__Host-device" : "device";
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
export const SESSION_IDLE_SECONDS = 30 * 60;
export const DEVICE_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;

export const sessionCookie = (token: string, maxAge = SESSION_MAX_AGE_SECONDS) =>
  cookie(SESSION_COOKIE, token, maxAge);

export const deviceCookie = (token: string) =>
  cookie(DEVICE_COOKIE, token, DEVICE_MAX_AGE_SECONDS);
