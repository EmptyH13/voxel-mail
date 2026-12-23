import "server-only";
import { z } from "zod";
import { clientIp } from "./ip";
import { findSession, readSessionToken } from "./session";

const MAX_BODY_CHARS = 64 * 1024;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const notFound = () => new HttpError(404, "Not found.");

interface Context {
  params: Promise<{ id?: string }>;
}

interface Authenticated<T> {
  input: T;
  id: string;
  adminId: string;
  owner: boolean;
  sessionId: string;
  ip: string;
  request: Request;
}

const NO_STORE = { "cache-control": "no-store" };

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const hosts = [request.headers.get("host"), request.headers.get("x-forwarded-host")];
  const site = request.headers.get("sec-fetch-site");
  const sameHost = origin && URL.canParse(origin) && hosts.includes(new URL(origin).host);
  const json = request.headers.get("content-type")?.startsWith("application/json");
  if (!sameHost || !json || (site && site !== "same-origin")) {
    throw new HttpError(403, "Origin not allowed.");
  }
}

export async function readInput<S extends z.ZodType>(request: Request, schema: S) {
  let raw: unknown;
  if (request.method === "GET") {
    raw = Object.fromEntries(new URL(request.url).searchParams);
  } else {
    const text = await request.text();
    if (text.length > MAX_BODY_CHARS) throw new HttpError(413, "Too much data.");
    try {
      raw = text ? JSON.parse(text) : {};
    } catch {
      throw new HttpError(400, "Invalid request.");
    }
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `Invalid value: ${issue?.path.join(".") || "request"}.`);
  }
  return parsed.data as z.infer<S>;
}

export async function respond(run: () => Promise<unknown>): Promise<Response> {
  try {
    const result = await run();
    if (result instanceof Response) return result;
    return Response.json(result ?? { ok: true }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json(
        { error: error.message },
        { status: error.status, headers: { ...error.headers, ...NO_STORE } },
      );
    }
    console.error("api/admin", error);
    return Response.json(
      { error: "Something went wrong on the server. Try again." },
      { status: 500, headers: NO_STORE },
    );
  }
}

export function adminRoute<S extends z.ZodType>(
  schema: S,
  handler: (context: Authenticated<z.infer<S>>) => Promise<unknown>,
) {
  return (request: Request, context: Context): Promise<Response> =>
    respond(async () => {
      const background = request.headers.get("x-background") === "1";
      const session = await findSession(readSessionToken(request.headers), !background);
      if (!session) throw new HttpError(401, "Your session has expired.");
      if (request.method !== "GET") assertSameOrigin(request);

      // Next passes params as undefined on routes without dynamic segments.
      const { id = "" } = (await context.params) ?? {};
      if (id && !z.uuid().safeParse(id).success) throw notFound();
      return handler({
        input: await readInput(request, schema),
        id,
        adminId: session.admin.id,
        owner: session.admin.owner,
        sessionId: session.id,
        ip: clientIp(request.headers),
        request,
      });
    });
}

export const emptySchema = z.object({});
export const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1);
export const querySchema = z.string().trim().max(200).default("");
