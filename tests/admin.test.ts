import { randomUUID } from "node:crypto";
import { globSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { objects, r2State, startHarness, stopHarness } from "./harness";

type Handler = (request: Request, context: { params: Promise<{ id: string } | undefined> }) => Promise<Response>;
type Method = "GET" | "POST" | "PATCH" | "DELETE";

const HOST = "https://web.test";
const PASSWORD = "contraseña-larga-1";
const TOTP = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const routes = new Map<string, Partial<Record<Method, Handler>>>();
let db: typeof import("@/lib/db").db;
let totpAt: typeof import("@/lib/totp").totpAt;
let cookie = "";
let ip = 0;

const currentStep = () => Math.floor(Date.now() / 30_000);

async function call(
  method: Method,
  path: string,
  options: { id?: string; body?: unknown; headers?: Record<string, string>; anonymous?: boolean } = {},
) {
  const [route, search = ""] = path.split("?");
  const handler = routes.get(route!)?.[method];
  if (!handler) throw new Error(`Missing ${method} ${route}`);
  const response = await handler(
    new Request(`${HOST}/api/admin/${route}?${search}`, {
      method,
      headers: {
        host: "web.test",
        origin: HOST,
        "content-type": "application/json",
        "x-nf-client-connection-ip": `10.0.0.${++ip}`,
        ...(!options.anonymous && { cookie }),
        ...options.headers,
      },
      body: method === "GET" ? undefined : JSON.stringify(options.body ?? {}),
    }),
    { params: Promise.resolve(options.id ? { id: options.id } : undefined) },
  );
  const text = await response.text();
  return { response, status: response.status, data: text ? JSON.parse(text) : null, text };
}

const signIn = (code: string, password = PASSWORD, headers = {}) =>
  call("POST", "login", { anonymous: true, headers, body: { username: "Root", password, code } });

async function seedMessage(alias: string, withFile = true) {
  const mailbox = await db().mailbox.upsert({
    where: { localPart_domain: { localPart: alias, domain: "test.com" } },
    create: { localPart: alias, domain: "test.com" },
    update: {},
  });
  const key = `att/${randomUUID()}/0`;
  if (withFile) objects.set(key, { body: Buffer.from("x"), uploaded: new Date() });
  const message = await db().message.create({
    data: {
      inboundId: randomUUID(),
      mailboxId: mailbox.id,
      fromAddress: "a@b.com",
      toAddress: `${alias}@test.com`,
      subject: "Hola",
      sizeBytes: 1,
      receivedAt: new Date(),
      attachments: withFile
        ? {
            create: {
              filename: 'año "1".pdf',
              contentType: "application/pdf",
              sizeBytes: 1,
              status: "STORED",
              r2Key: key,
            },
          }
        : undefined,
    },
    include: { attachments: true },
  });
  return { mailbox, message, key };
}

beforeAll(async () => {
  await startHarness();
  ({ db } = await import("@/lib/db"));
  ({ totpAt } = await import("@/lib/totp"));
  for (const file of globSync("src/app/api/admin/**/route.ts")) {
    const name = file.replaceAll("\\", "/").replace("src/app/api/admin/", "").replace("/route.ts", "");
    routes.set(name, await import(pathToFileURL(file).href));
  }
});

afterAll(async () => {
  await db?.().$disconnect();
  await stopHarness();
});

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  r2State.down = false;
  objects.clear();
  await db().auditLog.deleteMany();
  await db().account.deleteMany();
  await db().mailbox.deleteMany();
  await db().admin.deleteMany();
  const { provisionAdmin } = await import("@/lib/provision-admin");
  await provisionAdmin({ username: "root", password: PASSWORD, totpSecret: TOTP, totpStep: 0 });
  const { createSession } = await import("@/lib/session");
  const admin = await db().admin.findFirstOrThrow();
  cookie = `session=${await createSession(admin.id, "test", null)}`;
});

it("no admin endpoint answers without a session", async () => {
  let checked = 0;
  for (const [name, handlers] of routes) {
    if (name === "login") continue;
    for (const method of ["GET", "POST", "PATCH", "DELETE"] as const) {
      if (!handlers[method]) continue;
      const id = name.includes("[id]") ? randomUUID() : undefined;
      expect((await call(method, name, { id, anonymous: true })).status, `${method} ${name}`).toBe(401);
      expect(
        (await call(method, name, { id, anonymous: true, headers: { cookie: "session=fake" } })).status,
      ).toBe(401);
      checked += 1;
    }
  }
  expect(checked).toBe(17);
});

it("every write requires the same origin", async () => {
  for (const [name, handlers] of routes) {
    for (const method of ["POST", "PATCH", "DELETE"] as const) {
      if (!handlers[method]) continue;
      const id = name.includes("[id]") ? randomUUID() : undefined;
      for (const headers of [
        { origin: "https://evil.test" },
        { origin: "" },
        { "sec-fetch-site": "cross-site" },
        { "content-type": "text/plain" },
      ]) {
        expect((await call(method, name, { id, headers })).status, `${method} ${name}`).toBe(403);
      }
    }
  }
});

it("signs in with password and code, and the code works once", async () => {
  const code = totpAt(TOTP, currentStep());
  const first = await signIn(code);
  expect(first.status).toBe(200);
  expect(first.response.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict/);
  expect((await signIn(code)).status).toBe(401);
});

it("unknown user, wrong password and wrong code look the same", async () => {
  const code = totpAt(TOTP, currentStep());
  const answers = [
    await signIn(code, "otra-contraseña"),
    await signIn("000000" === code ? "000001" : "000000"),
    await call("POST", "login", {
      anonymous: true,
      body: { username: "nadie", password: PASSWORD, code },
    }),
  ];
  expect(new Set(answers.map((a) => `${a.status}${a.text}`)).size).toBe(1);
});

it("locks after 5 failures even if the next details are right", async () => {
  await Promise.all(Array.from({ length: 5 }, () => signIn("111111", "mala")));
  expect((await signIn(totpAt(TOTP, currentStep()))).status).toBe(401);
  expect((await db().admin.findFirstOrThrow()).lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  await db().admin.updateMany({ data: { lockedUntil: new Date(Date.now() - 1) } });
  expect((await signIn(totpAt(TOTP, currentStep()))).status).toBe(200);
});

it("limits attempts per IP", async () => {
  const headers = { "x-nf-client-connection-ip": "9.9.9.9" };
  const invalid = () => call("POST", "login", { anonymous: true, headers, body: {} });
  for (let i = 0; i < 15; i++) expect((await invalid()).status).toBe(400);
  expect((await invalid()).status).toBe(429);
});

it("the session expires when idle and auto-refresh does not extend it", async () => {
  const old = new Date(Date.now() - 20 * 60_000);
  await db().session.updateMany({ data: { lastSeenAt: old } });
  await call("GET", "mailboxes", { headers: { "x-background": "1" } });
  expect((await db().session.findFirstOrThrow()).lastSeenAt).toEqual(old);
  await call("GET", "mailboxes");
  expect((await db().session.findFirstOrThrow()).lastSeenAt.getTime()).toBeGreaterThan(old.getTime());
  await db().session.updateMany({ data: { lastSeenAt: new Date(Date.now() - 31 * 60_000) } });
  expect((await call("GET", "mailboxes")).status).toBe(401);
});

it("signing out invalidates the session on the server", async () => {
  expect((await call("POST", "logout")).status).toBe(200);
  expect((await call("GET", "mailboxes")).status).toBe(401);
});

it("creates, filters and changes addresses", async () => {
  const created = await call("POST", "mailboxes", { body: { alias: "Ventas", visibility: "PRIVATE" } });
  expect(created.data.address).toBe("ventas@test.com");
  const again = await call("POST", "mailboxes", { body: { alias: "ventas", visibility: "PUBLIC" } });
  expect(again.status).toBe(409);
  expect(
    (await call("POST", "mailboxes", { body: { alias: "a b", visibility: "PUBLIC" } })).status,
  ).toBe(400);
  await call("PATCH", "mailboxes/[id]", { id: created.data.id, body: { active: false } });
  expect((await call("GET", "mailboxes?active=false&visibility=PRIVATE&q=vent")).data.total).toBe(1);
  expect((await call("GET", "mailboxes?active=true")).data.total).toBe(0);
});

it("deletes only messages from the given inbox, with their files", async () => {
  const a = await seedMessage("a");
  const b = await seedMessage("b");
  const { data } = await call("DELETE", "mailboxes/[id]/messages", {
    id: a.mailbox.id,
    body: { ids: [a.message.id, b.message.id] },
  });
  expect(data.deleted).toBe(1);
  expect([...objects.keys()]).toEqual([b.key]);
  await call("DELETE", "mailboxes/[id]/messages", { id: b.mailbox.id, body: { all: true } });
  expect(objects.size).toBe(0);
  expect(await db().message.count()).toBe(0);
});

it("deleting the address removes messages and files, and keeps the account", async () => {
  const { mailbox } = await seedMessage("a");
  await seedMessage("a");
  const account = await call("POST", "accounts", {
    body: { platform: "X", mail: "a@test.com", mailboxId: mailbox.id },
  });
  expect((await call("DELETE", "mailboxes/[id]", { id: mailbox.id })).status).toBe(200);
  expect(await db().mailbox.count()).toBe(0);
  expect(objects.size).toBe(0);
  expect((await db().account.findUniqueOrThrow({ where: { id: account.data.id } })).mailboxId).toBeNull();
});

it("if R2 fails the message is kept and the action can be repeated", async () => {
  const { mailbox } = await seedMessage("a");
  r2State.down = true;
  expect((await call("DELETE", "mailboxes/[id]", { id: mailbox.id })).status).toBe(500);
  expect(await db().message.count()).toBe(1);
  r2State.down = false;
  expect((await call("DELETE", "mailboxes/[id]", { id: mailbox.id })).status).toBe(200);
  expect(await db().mailbox.count()).toBe(0);
});

it("attachments use a signed, short-lived download link", async () => {
  const { message } = await seedMessage("a");
  const { response } = await call("GET", "attachments/[id]", { id: message.attachments[0]!.id });
  expect(response.status).toBe(302);
  const url = new URL(response.headers.get("location")!);
  expect(url.searchParams.get("X-Amz-Expires")).toBe("60");
  expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
  expect(url.searchParams.get("response-content-disposition")).toBe(
    `attachment; filename="a_o _1_.pdf"; filename*=UTF-8''a%C3%B1o%20%221%22.pdf`,
  );
});

it("encrypts secrets, never lists them and logs every reveal", async () => {
  const { mailbox } = await seedMessage("a", false);
  const { data } = await call("POST", "accounts", {
    body: {
      platform: "GitHub",
      mail: "a@test.com",
      password: "súper-secreta",
      keyRecovery: "clave-1",
      mailboxId: mailbox.id,
      makePrivate: true,
    },
  });
  const row = await db().account.findUniqueOrThrow({ where: { id: data.id } });
  expect(row.passwordEnc).toMatch(/^v1\./);
  expect(JSON.stringify(row)).not.toContain("súper-secreta");
  expect((await db().mailbox.findUniqueOrThrow({ where: { id: mailbox.id } })).visibility).toBe("PRIVATE");

  const list = await call("GET", "accounts?q=github");
  expect(list.data.items[0].has).toEqual({ password: true, keyRecovery: true, securityMail: false });
  expect(list.text).not.toMatch(/v1\.|súper-secreta|Enc"/);

  const reveal = (field: string) =>
    call("POST", "accounts/[id]/reveal", { id: data.id, body: { field, via: "show" } });
  expect((await reveal("password")).data.value).toBe("súper-secreta");
  expect((await reveal("securityMail")).status).toBe(404);
  const logs = await db().auditLog.findMany({ where: { action: "account_reveal" } });
  expect(logs).toHaveLength(1);
  expect(logs[0]!.meta).toMatchObject({ field: "password", platform: "GitHub" });
  expect(JSON.stringify(await db().auditLog.findMany())).not.toContain("súper-secreta");

  await call("PATCH", "accounts/[id]", { id: data.id, body: { notes: "n", keyRecovery: null } });
  const edited = await db().account.findUniqueOrThrow({ where: { id: data.id } });
  expect(edited).toMatchObject({
    passwordEnc: row.passwordEnc,
    keyRecoveryEnc: null,
    mailboxId: mailbox.id,
    publishedAt: row.publishedAt,
  });
  expect(edited.editedAt).not.toBeNull();
});

it("a changed or moved ciphertext does not decrypt", async () => {
  const { encrypt, decrypt } = await import("@/lib/crypto");
  const sealed = encrypt("hola", "a:1");
  expect(decrypt(sealed, "a:1")).toBe("hola");
  expect(() => decrypt(sealed, "a:2")).toThrow();
  expect(() => decrypt(`${sealed.slice(0, -2)}AA`, "a:1")).toThrow();
  expect(encrypt("hola", "a:1")).not.toBe(sealed);
});

it("TOTP matches the RFC 6238 vectors", () => {
  expect(totpAt(TOTP, Math.floor(59 / 30))).toBe("287082");
  expect(totpAt(TOTP, Math.floor(1_111_111_109 / 30))).toBe("081804");
  expect(totpAt(TOTP, Math.floor(20_000_000_000 / 30))).toBe("353130");
});

it("the proxy hides the internal path and protects the admin one", async () => {
  const { proxy } = await import("@/proxy");
  const visit = (path: string, withCookie = false) =>
    proxy(new NextRequest(`${HOST}${path}`, { headers: withCookie ? { cookie: "session=x" } : {} }));
  const rewrite = (r: Response) => r.headers.get("x-middleware-rewrite");
  expect(rewrite(visit("/admin-ui/login", true))).toBe(`${HOST}/not-found/route`);
  expect(visit("/test-panel/mail").headers.get("location")).toBe(`${HOST}/test-panel/login`);
  expect(rewrite(visit("/test-panel/mail", true))).toBe(`${HOST}/admin-ui/mail`);
  expect(rewrite(visit("/test-panel/login"))).toBe(`${HOST}/admin-ui/login`);
  expect(rewrite(visit("/test-panel-2", true))).toBeNull();
  expect(visit("/api/admin/stats").status).toBe(401);
  expect(visit("/api/inbound").headers.get("x-middleware-next")).toBe("1");
});
