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
const BACKUP_PREFIX = "backup/";
const BACKUP_HOURS_UTC = [6, 7];
const BACKUP_DAYS = 14;
const MAX_BACKUP_STEPS = 30;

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

async function retryPending(env: Env) {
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
}

// Runs once a day. While it is unfinished, every cron run inside the time window tries again.
async function backUp(env: Env, now: Date) {
  if (!BACKUP_HOURS_UTC.includes(now.getUTCHours())) return;
  const day = now.toISOString().slice(0, 10);
  if (await env.BUCKET.head(`${BACKUP_PREFIX}${day}/done.json`)) return;

  let cursor: unknown = null;
  for (let step = 0; step < MAX_BACKUP_STEPS; step++) {
    const result: { next: unknown } = await post(env, "/api/backup", { day, cursor });
    cursor = result.next;
    if (!cursor) break;
  }
  if (cursor) throw new Error("the backup has too many parts");

  const oldest = new Date(now.getTime() - BACKUP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const { objects } = await env.BUCKET.list({ prefix: BACKUP_PREFIX, limit: 1000 });
  const expired = objects
    .map(({ key }) => key)
    .filter((key) => key.slice(BACKUP_PREFIX.length).split("/")[0]! < oldest);
  if (expired.length) await env.BUCKET.delete(expired);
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

  async scheduled(controller, env) {
    await retryPending(env);
    try {
      await backUp(env, new Date(controller.scheduledTime));
    } catch (error) {
      console.error("backup failed", String(error));
    }
  },
} satisfies ExportedHandler<Env>;
