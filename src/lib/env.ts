import "server-only";
import { z } from "zod";
import { ADMIN_INTERNAL_SEGMENT, ADMIN_PATH_PATTERN } from "./admin-config";

// Official Cloudflare test keys: they always pass. Only accepted in development.
const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
const TURNSTILE_TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";

const schema = z
  .object({
    DATABASE_URL: z.string().min(1),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
    MAIL_DOMAIN: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/),
    INBOUND_HMAC_SECRET: z.string().min(32),
    R2_ENDPOINT: z.url(),
    R2_ACCESS_KEY_ID: z.string().min(1),
    R2_SECRET_ACCESS_KEY: z.string().min(1),
    R2_BUCKET: z.string().min(1),
    R2_STORAGE_LIMIT_MB: z.coerce.number().int().positive().default(9000),
    ADMIN_PATH: z
    .string()
    .regex(ADMIN_PATH_PATTERN)
    .refine((value) => value !== ADMIN_INTERNAL_SEGMENT),
    ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i),
    TURNSTILE_SITE_KEY: z.string().min(1).default(TURNSTILE_TEST_SITE_KEY),
    TURNSTILE_SECRET_KEY: z.string().min(1).default(TURNSTILE_TEST_SECRET_KEY),
})
  .refine(
    (value) =>
      process.env.NODE_ENV !== "production" ||
      (value.TURNSTILE_SITE_KEY !== TURNSTILE_TEST_SITE_KEY &&
        value.TURNSTILE_SECRET_KEY !== TURNSTILE_TEST_SECRET_KEY),
    { path: ["TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY"] },
  );

let cached: z.infer<typeof schema> | undefined;

export function env() {
  if (cached) return cached;
  const result = schema.safeParse(
    Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== "")),
  );
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Missing or invalid environment variables: ${names.join(", ")}`);
  }
  cached = result.data;
  return cached;
}
