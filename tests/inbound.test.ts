import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { signRequest } from "@/lib/hmac";
import { objects, r2State, SECRET, startHarness, stopHarness } from "./harness";

const realFetch = globalThis.fetch;
let webUp = true;
let db: typeof import("@/lib/db").db;
let worker: { email: Function; scheduled: Function };
let routes: Record<string, (request: Request) => Promise<Response>>;

const bucket = {
  async put(key: string, body: ArrayBuffer, options: { customMetadata: Record<string, string> }) {
    objects.set(key, { body: Buffer.from(body), meta: options.customMetadata, uploaded: new Date() });
  },
  async list({ prefix }: { prefix: string }) {
    return {
      objects: [...objects]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ key, uploaded: value.uploaded, customMetadata: value.meta })),
    };
  },
  async head(key: string) {
    return objects.get(key) ?? null;
  },
  async delete(keys: string[]) {
    keys.forEach((key) => objects.delete(key));
  },
};
const workerEnv = {
  BUCKET: bucket,
  MAIL_DOMAIN: "test.com",
  WEB_URL: "https://web.test",
  INBOUND_HMAC_SECRET: SECRET,
};
const keys = (prefix: string) => [...objects.keys()].filter((key) => key.startsWith(prefix));

function mime(attachments: { name: string; content: Buffer }[] = [], subject = "Hola") {
  const parts = attachments.map(
    ({ name, content }) =>
      `--B\r\nContent-Type: application/octet-stream; name="${name}"\r\nContent-Disposition: attachment; filename="${name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${content.toString("base64").replace(/(.{76})/g, "$1\r\n")}\r\n`,
  );
  return Buffer.from(
    `From: Ana <ana@gmail.com>\r\nTo: hola@test.com\r\nSubject: ${subject}\r\nDate: Tue, 22 Dec 2026 10:00:00 +0000\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=B\r\n\r\n--B\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>código 123</p>\r\n${parts.join("")}--B--\r\n`,
  );
}
const deliver = (to: string, raw = mime()) =>
  worker.email({ to, from: "bounce@gmail.com", raw: new Response(new Uint8Array(raw)).body }, workerEnv, {});

beforeAll(async () => {
  await startHarness();
  ({ db } = await import("@/lib/db"));
  routes = {
    "/api/inbound": (await import("@/app/api/inbound/route")).POST,
    "/api/backup": (await import("@/app/api/backup/route")).POST,
    "/api/inbound/check": (await import("@/app/api/inbound/check/route")).POST,
  };
  worker = (await import("../worker/src/index")).default as unknown as typeof worker;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.host !== "web.test") return realFetch(input, init);
    if (!webUp) return new Response(null, { status: 503 });
    return routes[url.pathname]!(new Request(url, init));
  });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await db?.().$disconnect();
  await stopHarness();
});

beforeEach(async () => {
  webUp = true;
  r2State.down = false;
  objects.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db().mailbox.deleteMany();
  const { id: adminId } = await db().admin.upsert({
    where: { username: "owner" },
    create: { username: "owner", passwordHash: "x" },
    update: {},
  });
  await db().mailbox.createMany({
    data: [
      { adminId, localPart: "hola", domain: "test.com" },
      { adminId, localPart: "off", domain: "test.com", active: false },
      { adminId, localPart: "priv", domain: "test.com", visibility: "PRIVATE" },
    ],
  });
});

it("stores the email, uploads what is allowed and removes the raw copy", async () => {
  await deliver("Hola@Test.com", mime([
    { name: "a.pdf", content: Buffer.from("%PDF-1.7 x") },
    { name: "b.exe", content: Buffer.from("MZ") },
  ]));
  const message = await db().message.findFirstOrThrow({
    include: { attachments: { orderBy: { filename: "asc" } } },
  });
  expect(message).toMatchObject({ fromAddress: "ana@gmail.com", fromName: "Ana", subject: "Hola" });
  expect(message.html).toContain("código 123");
  expect(message.attachments.map((a) => [a.filename, a.status, a.r2Key !== null])).toEqual([
    ["a.pdf", "STORED", true],
    ["b.exe", "BLOCKED_TYPE", false],
  ]);
  expect(keys("att/")).toHaveLength(1);
  expect(keys("raw/")).toHaveLength(0);
});

it("drops missing, disabled or foreign addresses", async () => {
  await deliver("nadie@test.com");
  await deliver("off@test.com");
  await deliver("hola@otro.com");
  expect(await db().message.count()).toBe(0);
  expect(objects.size).toBe(0);
});

it("a private address does receive mail", async () => {
  await deliver("priv@test.com");
  expect(await db().message.count()).toBe(1);
});

it("keeps an email over 10 MB without its attachment", async () => {
  const big = Buffer.alloc(11 * 1024 * 1024, 1);
  big.write("%PDF");
  await deliver("hola@test.com", mime([{ name: "big.pdf", content: big }]));
  const message = await db().message.findFirstOrThrow({ include: { attachments: true } });
  expect(message.attachments[0]?.status).toBe("TOO_LARGE");
  expect(objects.size).toBe(0);
});

it("when the site is down, the cron delivers later without duplicates", async () => {
  webUp = false;
  await deliver("hola@test.com");
  await deliver("nadie@test.com");
  expect(keys("raw/")).toHaveLength(2);
  webUp = true;
  await worker.scheduled({}, workerEnv, {});
  expect(await db().message.count()).toBe(0);
  for (const object of objects.values()) object.uploaded = new Date(Date.now() - 10 * 60_000);
  await worker.scheduled({}, workerEnv, {});
  await worker.scheduled({}, workerEnv, {});
  expect(await db().message.count()).toBe(1);
  expect(objects.size).toBe(0);
});

it("an R2 failure leaves no half-stored message", async () => {
  r2State.down = true;
  await deliver("hola@test.com", mime([{ name: "a.pdf", content: Buffer.from("%PDF-1") }]));
  expect(await db().message.count()).toBe(0);
  expect(keys("raw/")).toHaveLength(1);
});

it("simultaneous deliveries of one id create a single message", async () => {
  const id = crypto.randomUUID();
  objects.set(`raw/${id}.eml`, { body: mime(), uploaded: new Date() });
  const body = JSON.stringify({ id, to: "hola@test.com", from: "a@b.com", receivedAt: new Date().toISOString() });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const send = () =>
    routes["/api/inbound"]!(
      new Request("https://web.test/api/inbound", {
        method: "POST",
        body,
        headers: {
          "x-mail-timestamp": timestamp,
          "x-mail-signature": signRequest(SECRET, timestamp, "/api/inbound", body),
        },
      }),
    );
  const statuses = (await Promise.all([send(), send(), send()])).map((r) => r.status);
  expect(statuses).toEqual([200, 200, 200]);
  expect(await db().message.count()).toBe(1);
});

it("rejects unsigned requests", async () => {
  for (const [path, route] of Object.entries(routes)) {
    const response = await route(new Request(`https://web.test${path}`, { method: "POST", body: "{}" }));
    expect(response.status).toBe(401);
  }
});

it("throws away mail from blocked senders and their subdomains", async () => {
  const { adminId } = await db().mailbox.findFirstOrThrow();
  await db().blockedSender.create({ data: { adminId, pattern: "@gmail.com" } });
  await deliver("hola@test.com", mime([{ name: "a.pdf", content: Buffer.from("%PDF-1") }]));
  expect(await db().message.count()).toBe(0);
  expect(objects.size).toBe(0);
  await db().blockedSender.updateMany({ data: { pattern: "ana@gmail.com" } });
  await deliver("hola@test.com");
  expect(await db().message.count()).toBe(0);
  await db().blockedSender.updateMany({ data: { pattern: "@mail.com" } });
  await deliver("hola@test.com");
  expect(await db().message.count()).toBe(1);
  await db().blockedSender.deleteMany();
});

it("backs up once a day, encrypted, and restores what was lost", async () => {
  await deliver("hola@test.com", mime([{ name: "b.exe", content: Buffer.from("MZ") }]));
  await deliver("priv@test.com");
  const { adminId } = await db().mailbox.findFirstOrThrow();
  await db().account.create({ data: { adminId, platform: "X", mail: "m", passwordEnc: "sealed" } });
  await db().auditLog.create({ data: { adminId, action: "login" } });
  await db().auditLog.create({ data: { adminId, action: "account_reveal", meta: { via: "show" } } });
  objects.set("backup/2026-12-01/000.bin", { body: Buffer.from("old"), uploaded: new Date() });
  const at = (time: string) => worker.scheduled({ scheduledTime: Date.parse(time) }, workerEnv, {});

  await at("2026-12-24T05:45:00Z");
  expect(keys("backup/2026-12-24")).toHaveLength(0);
  await at("2026-12-24T06:00:00Z");
  expect(keys("backup/").sort()).toEqual([
    "backup/2026-12-24/000.bin",
    "backup/2026-12-24/001.bin",
    "backup/2026-12-24/done.json",
  ]);
  const part = objects.get("backup/2026-12-24/001.bin")!;
  expect(part.body.toString("latin1")).not.toContain("123");
  const written = part.uploaded;
  await at("2026-12-24T06:15:00Z");
  expect(objects.get("backup/2026-12-24/001.bin")!.uploaded).toBe(written);

  const { checkBackup, restoreBackup } = await import("@/lib/backup");
  expect(await checkBackup("2026-12-24")).toMatchObject({ mailboxes: 3, accounts: 1, messages: 2 });
  const before = await db().message.findMany({ orderBy: { id: "asc" }, include: { attachments: true } });
  const logs = await db().auditLog.findMany({ orderBy: { id: "asc" } });

  await db().message.deleteMany({ where: { toAddress: "priv@test.com" } });
  expect(await restoreBackup("2026-12-24")).toMatchObject({ messages: 1, mailboxes: 0 });
  await db().auditLog.deleteMany();
  await db().account.deleteMany();
  await db().mailbox.deleteMany();
  await db().admin.deleteMany();
  expect(await restoreBackup("2026-12-24")).toMatchObject({ mailboxes: 3, accounts: 1, messages: 2 });
  expect(
    await db().message.findMany({ orderBy: { id: "asc" }, include: { attachments: true } }),
  ).toEqual(before);
  expect(await db().auditLog.findMany({ orderBy: { id: "asc" } })).toEqual(logs);

  const [a, b] = [objects.get("backup/2026-12-24/000.bin")!, part];
  objects.set("backup/2026-12-24/001.bin", a);
  await expect(checkBackup("2026-12-24")).rejects.toThrow();
  objects.set("backup/2026-12-24/001.bin", b);
  await db().account.deleteMany();
});

it("splits a large backup into parts", async () => {
  const mailbox = await db().mailbox.findFirstOrThrow();
  await db().message.createMany({
    data: Array.from({ length: 2150 }, (_, i) => ({
      inboundId: crypto.randomUUID(),
      mailboxId: mailbox.id,
      fromAddress: "a@b.com",
      toAddress: "hola@test.com",
      subject: `n${i}`,
      sizeBytes: 1,
      receivedAt: new Date(),
    })),
  });
  await worker.scheduled({ scheduledTime: Date.parse("2026-12-25T07:00:00Z") }, workerEnv, {});
  expect(keys("backup/2026-12-25")).toHaveLength(5);
  const { checkBackup } = await import("@/lib/backup");
  expect(await checkBackup("2026-12-25")).toMatchObject({ messages: 2150 });
});

it("tolerates NUL in the content", async () => {
  await deliver("hola@test.com", mime([], "a\0b"));
  expect(await db().message.count()).toBe(1);
});

it("deleting the address cascades to messages and attachments", async () => {
  await deliver("hola@test.com", mime([{ name: "b.exe", content: Buffer.from("MZ") }]));
  await db().mailbox.deleteMany({ where: { localPart: "hola" } });
  expect(await db().message.count()).toBe(0);
  expect(await db().attachment.count()).toBe(0);
});
