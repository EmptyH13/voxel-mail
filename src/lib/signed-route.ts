import "server-only";
import type { z } from "zod";
import { env } from "./env";
import { verifyRequest } from "./hmac";

const MAX_BODY_CHARS = 8 * 1024;

export async function handleSigned<S extends z.ZodType>(
  request: Request,
  path: string,
  schema: S,
  handler: (data: z.infer<S>) => Promise<unknown>,
): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  const reply = (body: unknown, status: number) => Response.json(body, { status, headers });
  try {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_CHARS) {
      return reply({ error: "payload_too_large" }, 413);
    }
    const body = await request.text();
    if (body.length > MAX_BODY_CHARS) return reply({ error: "payload_too_large" }, 413);

    const valid = verifyRequest({
      secret: env().INBOUND_HMAC_SECRET,
      timestamp: request.headers.get("x-mail-timestamp"),
      signature: request.headers.get("x-mail-signature"),
      path,
      body,
    });
    if (!valid) return reply({ error: "unauthorized" }, 401);

    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return reply({ error: "invalid_json" }, 400);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) return reply({ error: "invalid_payload" }, 400);
    return reply(await handler(parsed.data), 200);
  } catch (error) {
    console.error(path, error);
    return reply({ error: "internal_error" }, 500);
  }
}
