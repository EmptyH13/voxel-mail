interface Env {
  BUCKET: R2Bucket;
  MAIL_DOMAIN: string;
  WEB_URL: string;
  INBOUND_HMAC_SECRET: string;
}

interface Envelope {
  id: string;
  to: string;
  from: string;
  receivedAt: string;
}

const RAW_PREFIX = "raw/";
const RETRY_AFTER_MS = 2 * 60_000;
const RETRY_BATCH = 10;

async function sign(secret: string, payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function post<T>(env: Env, path: string, data: unknown): Promise<T> {
  const body = JSON.stringify(data);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = await sign(env.INBOUND_HMAC_SECRET, `${timestamp}.${path}.${body}`);
  const response = await fetch(new URL(path, env.WEB_URL), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-mail-timestamp": timestamp,
      "x-mail-signature": signature,
    },
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`${path} responded ${response.status}`);
  return response.json<T>();
}

async function isAccepted(env: Env, to: string): Promise<boolean> {
  try {
    const { accept } = await post<{ accept: boolean }>(env, "/api/inbound/check", { to });
    return accept;
  } catch (error) {
    // If the site is down, the email is kept and the cron decides later.
    console.error("check failed, keeping the email", String(error));
    return true;
  }
}

export default {
  async email(message, env) {
    const to = message.to.trim().toLowerCase();
    if (!to.endsWith(`@${env.MAIL_DOMAIN.toLowerCase()}`)) return;
    if (!(await isAccepted(env, to))) return;

    const envelope: Envelope = {
      id: crypto.randomUUID(),
      to,
      from: message.from.trim(),
      receivedAt: new Date().toISOString(),
    };
    const raw = await new Response(message.raw).arrayBuffer();
    await env.BUCKET.put(`${RAW_PREFIX}${envelope.id}.eml`, raw, {
      customMetadata: {
        to: encodeURIComponent(envelope.to),
        from: encodeURIComponent(envelope.from),
        receivedAt: envelope.receivedAt,
      },
    });

    try {
      await post(env, "/api/inbound", envelope);
    } catch (error) {
      console.error("delivery pending, the cron will retry", envelope.id, String(error));
    }
  },

  async scheduled(_controller, env) {
    const { objects } = await env.BUCKET.list({
      prefix: RAW_PREFIX,
      limit: 1000,
      include: ["customMetadata"],
    });
    const pending = objects
      .filter((object) => Date.now() - object.uploaded.getTime() > RETRY_AFTER_MS)
      .map((object) => ({ object, order: Math.random() }))
      .sort((a, b) => a.order - b.order)
      .slice(0, RETRY_BATCH);

    for (const { object } of pending) {
      const meta = object.customMetadata;
      if (!meta?.to || !meta.receivedAt) continue;
      try {
        await post(env, "/api/inbound", {
          id: object.key.slice(RAW_PREFIX.length, -".eml".length),
          to: decodeURIComponent(meta.to),
          from: decodeURIComponent(meta.from ?? ""),
          receivedAt: meta.receivedAt,
        } satisfies Envelope);
      } catch (error) {
        console.error("retry failed", object.key, String(error));
      }
    }
  },
} satisfies ExportedHandler<Env>;
