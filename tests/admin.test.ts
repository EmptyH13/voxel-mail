import { randomUUID } from "node:crypto";
import { globSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { objects, r2State, startHarness, stopHarness } from "./harness";

type Handler = (request: Request, context: { params: Promise<{ id: string } | undefined> }) => Promise<Response>;
type Method = "GET" | "POST" | "PATCH" | "DELETE";

const HOST = "https://web.test";
const PASSWORD = "contraseña-larga-1";
const routes = new Map<string, Partial<Record<Method, Handler>>>();
let db: typeof import("@/lib/db").db;
let cookie = "";
let adminId = "";
let ip = 0;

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

const signIn = (password = PASSWORD, headers = {}) =>
  call("POST", "login", { anonymous: true, headers, body: { username: "Root", password } });

async function seedMessage(alias: string, withFile = true) {
  const mailbox = await db().mailbox.upsert({
    where: { localPart_domain: { localPart: alias, domain: "test.com" } },
    create: { adminId, localPart: alias, domain: "test.com" },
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
  for (const file of globSync("src/app/api/admin/**/route.ts")) {
    const name = file.replaceAll("\\", "/").replace("src/app/api/admin/", "").replace("/route.ts", "");
    routes.set(name, await import(pathToFileURL(file).href));
  }
});

afterAll(async () => {
  await db?.().$disconnect();
  await stopHarness();
});

afterEach(() => {
  vi.useRealTimers();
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
  await provisionAdmin({ username: "root", password: PASSWORD });
  const { createSession } = await import("@/lib/session");
  const admin = await db().admin.findFirstOrThrow();
  adminId = admin.id;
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
  expect(checked).toBe(27);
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

it("signs in with the right password", async () => {
  const answer = await signIn();
  expect(answer.status).toBe(200);
  expect(answer.response.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict/);
});

it("unknown user and wrong password look the same", async () => {
  const answers = [
    await signIn("otra-contraseña"),
    await call("POST", "login", {
      anonymous: true,
      body: { username: "nadie", password: PASSWORD },
    }),
  ];
  expect(answers[0]!.status).toBe(401);
  expect(new Set(answers.map((a) => `${a.status}${a.text}`)).size).toBe(1);
});

it("locks after 5 failures even if the next details are right", async () => {
  await Promise.all(Array.from({ length: 5 }, () => signIn("mala")));
  expect((await signIn()).status).toBe(401);
  expect((await db().admin.findFirstOrThrow()).lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  await db().admin.updateMany({ data: { lockedUntil: new Date(Date.now() - 1) } });
  expect((await signIn()).status).toBe(200);
});

it("each lock lasts longer than the previous one", async () => {
  for (const minutes of [15, 60, 360, 360]) {
    await Promise.all(Array.from({ length: 5 }, () => signIn("mala")));
    const { lockedUntil } = await db().admin.findFirstOrThrow();
    expect(Math.round((lockedUntil!.getTime() - Date.now()) / 60_000)).toBe(minutes);
    await db().admin.updateMany({ data: { lockedUntil: new Date(Date.now() - 1) } });
  }
});

it("parallel guesses cannot get past the lock", async () => {
  await Promise.all(Array.from({ length: 24 }, () => signIn("mala")));
  expect((await signIn()).status).toBe(401);
  expect((await db().admin.findFirstOrThrow()).lockCount).toBe(1);
});

it("strangers cannot lock out a known device, which has its own limit", async () => {
  const cookies = (await signIn()).response.headers.getSetCookie();
  const device = cookies.find((value) => value.startsWith("device="))!;
  expect(device).toMatch(/HttpOnly; SameSite=Strict/);
  const known = { cookie: device.split(";")[0]! };
  await Promise.all(Array.from({ length: 5 }, () => signIn("mala")));
  expect((await signIn()).status).toBe(401);
  expect((await signIn(PASSWORD, known)).status).toBe(200);
  expect((await signIn()).status).toBe(401);
  expect((await signIn(PASSWORD, { cookie: `${known.cookie}x` })).status).toBe(401);
  for (let i = 0; i < 10; i++) expect((await signIn("mala", known)).status).toBe(401);
  expect((await signIn(PASSWORD, known)).status).toBe(401);
});

it("changing the password forgets known devices", async () => {
  const cookies = (await signIn()).response.headers.getSetCookie();
  const known = { cookie: cookies.find((value) => value.startsWith("device="))!.split(";")[0]! };
  const { provisionAdmin } = await import("@/lib/provision-admin");
  await provisionAdmin({ username: "root", password: "otra-clave-larga" });
  await Promise.all(Array.from({ length: 5 }, () => signIn("mala")));
  expect((await signIn("otra-clave-larga", known)).status).toBe(401);
});

it("changes the password from the panel, keeps this session and ends the others", async () => {
  const { createSession } = await import("@/lib/session");
  await createSession(adminId, "test", null);
  const change = (current: string, next: string) =>
    call("POST", "password", { body: { current, next } });
  expect((await change("mala", "otra-clave-larga")).status).toBe(400);
  expect((await change(PASSWORD, "corta")).status).toBe(400);
  expect((await change(PASSWORD, PASSWORD)).status).toBe(400);
  const changed = await change(PASSWORD, "otra-clave-larga");
  expect(changed.status).toBe(200);
  expect(changed.response.headers.get("set-cookie")).toMatch(/^device=/);
  expect(await db().session.count()).toBe(1);
  expect((await call("GET", "mailboxes")).status).toBe(200);
  expect((await signIn()).status).toBe(401);
  expect((await signIn("otra-clave-larga")).status).toBe(200);
  for (let i = 0; i < 5; i++) expect((await change("mala", "x".repeat(12))).status).toBe(400);
  expect((await change("otra-clave-larga", "x".repeat(12))).status).toBe(429);
});

it("asks for a check after 2 failures from one network, whoever the user is", async () => {
  let accepts = false;
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).includes("challenges.cloudflare.com")
      ? Response.json({ success: accepts })
      : real(input, init),
  );
  try {
    for (const username of ["Root", "nadie"]) {
      const network = username === "Root" ? "2001:db8:1:1" : "2001:db8:2:2";
      const attempt = (password: string, host: number, token?: string) =>
        call("POST", "login", {
          anonymous: true,
          headers: { "x-nf-client-connection-ip": `${network}::${host}` },
          body: { username, password, token },
        });
      for (const host of [1, 2]) expect((await attempt("mala", host)).status).toBe(401);
      const blocked = await attempt(PASSWORD, 3);
      expect([blocked.status, blocked.data.error]).toEqual([403, "challenge"]);
      accepts = false;
      expect((await attempt(PASSWORD, 4, "bad")).status).toBe(403);
      accepts = true;
      expect((await attempt(PASSWORD, 5, "good")).status).toBe(username === "Root" ? 200 : 401);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it("each admin only sees and changes their own things", async () => {
  const { mailbox, message } = await seedMessage("mine");
  const account = await call("POST", "accounts", {
    body: { platform: "Mine", mail: "m@test.com", password: "secreto-1" },
  });
  const { provisionAdmin } = await import("@/lib/provision-admin");
  const { createSession } = await import("@/lib/session");
  await provisionAdmin({ username: "other", password: PASSWORD });
  const other = await db().admin.findUniqueOrThrow({ where: { username: "other" } });
  const owner = cookie;
  cookie = `session=${await createSession(other.id, "test", null)}`;

  for (const list of ["mailboxes", "accounts"]) {
    expect((await call("GET", list)).data.total, list).toBe(0);
  }
  expect((await call("GET", "accounts")).data.platforms).toEqual([]);
  expect((await call("GET", "mailboxes/[id]/messages", { id: mailbox.id })).data.total).toBe(0);
  expect((await call("GET", `stats?since=${new Date(0).toISOString()}`)).data).toMatchObject({
    activeMailboxes: 0,
    mailboxes: 0,
    today: 0,
    messages: 0,
    accounts: 0,
  });
  expect((await call("GET", "audit")).text).not.toMatch(/Mine|"root"/);

  const denied: [Method, string, string, unknown?][] = [
    ["GET", "mailboxes/[id]", mailbox.id],
    ["PATCH", "mailboxes/[id]", mailbox.id, { active: false }],
    ["DELETE", "mailboxes/[id]", mailbox.id],
    ["DELETE", "mailboxes/[id]/messages", mailbox.id, { all: true }],
    ["GET", "messages/[id]", message.id],
    ["GET", "attachments/[id]", message.attachments[0]!.id],
    ["PATCH", "accounts/[id]", account.data.id, { notes: "x" }],
    ["DELETE", "accounts/[id]", account.data.id],
    ["POST", "accounts/[id]/reveal", account.data.id, { field: "password", via: "show" }],
  ];
  for (const [method, path, id, body] of denied) {
    expect((await call(method, path, { id, body })).status, `${method} ${path}`).toBe(404);
  }
  const linked = { platform: "X", mail: "x@test.com", mailboxId: mailbox.id, makePrivate: true };
  expect((await call("POST", "accounts", { body: linked })).status).toBe(400);

  cookie = owner;
  expect((await call("GET", "mailboxes")).data.items[0]).toMatchObject({ messages: 1, active: true });
  expect((await call("GET", "accounts")).data.total).toBe(1);
});

it("asks new devices for the phone code, once per code", async () => {
  // The clock stays inside one 30-second step, so the codes do not expire halfway.
  const middle = Math.floor(Date.now() / 30_000) * 30_000 + 15_000;
  vi.useFakeTimers({ toFake: ["Date"], now: middle });
  const { totpAt } = await import("@/lib/totp");
  const act = (body: unknown) => call("POST", "two-step", { body });
  expect((await act({ action: "start", current: "mala" })).status).toBe(400);
  const { data: setup } = await act({ action: "start", current: PASSWORD });
  expect(setup.qr).toMatch(/^data:image\/png/);
  expect((await signIn()).status).toBe(200);
  expect((await act({ action: "enable", code: "000000" })).status).toBe(400);

  const step = Math.floor(Date.now() / 30_000);
  const enabled = await act({ action: "enable", code: totpAt(setup.secret, step - 1) });
  expect(enabled.status).toBe(200);
  expect(JSON.stringify(await db().admin.findFirstOrThrow())).not.toContain(setup.secret);
  const known = { cookie: enabled.response.headers.get("set-cookie")!.split(";")[0]! };

  const withCode = (code?: string, password = PASSWORD) =>
    call("POST", "login", { anonymous: true, body: { username: "root", password, code } });
  const asked = await withCode();
  expect([asked.status, asked.data.error]).toEqual([403, "code"]);
  expect((await withCode(undefined, "mala")).data.error).not.toBe("code");
  expect((await signIn(PASSWORD, known)).status).toBe(200);
  expect((await withCode(totpAt(setup.secret, step - 1))).status).toBe(401);
  // The attempts above are close to the lock, which has its own tests.
  await db().admin.updateMany({ data: { failedAttempts: 0 } });
  const fresh = totpAt(setup.secret, step + 1);
  const both = await Promise.all([withCode(fresh), withCode(fresh)]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 401]);

  expect((await act({ action: "disable", current: PASSWORD })).status).toBe(200);
  expect((await signIn()).status).toBe(200);
});

it("missing codes count towards the lock", async () => {
  const { totpAt } = await import("@/lib/totp");
  const { data } = await call("POST", "two-step", { body: { action: "start", current: PASSWORD } });
  const step = Math.floor(Date.now() / 30_000);
  await call("POST", "two-step", { body: { action: "enable", code: totpAt(data.secret, step) } });
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await signIn()).status);
  expect(statuses).toEqual([403, 403, 403, 403, 401, 401]);
  expect((await db().admin.findFirstOrThrow()).lockedUntil).not.toBeNull();
});

it("a remote attacker with the password cannot guess the code, and the owner is warned", async () => {
  const middle = Math.floor(Date.now() / 30_000) * 30_000 + 15_000;
  vi.useFakeTimers({ toFake: ["Date"], now: middle });
  const { totpAt } = await import("@/lib/totp");
  const { data } = await call("POST", "two-step", { body: { action: "start", current: PASSWORD } });
  const step = Math.floor(Date.now() / 30_000);
  const enabled = await call("POST", "two-step", {
    body: { action: "enable", code: totpAt(data.secret, step - 1) },
  });
  const known = { cookie: enabled.response.headers.get("set-cookie")!.split(";")[0]! };
  expect((await signIn(PASSWORD, known)).status).toBe(200);
  expect((await signIn(PASSWORD, known)).status).toBe(200);

  vi.setSystemTime(middle + 1000);
  const attack = (code: unknown, headers = {}) =>
    call("POST", "login", { anonymous: true, headers, body: { username: "root", password: PASSWORD, code } });
  const valid = [step - 1, step, step + 1].map((s) => totpAt(data.secret, s));
  const wrong = Array.from({ length: 40 }, (_, i) => String(100_000 + i)).filter((c) => !valid.includes(c));
  const guesses = await Promise.all(wrong.map((code) => attack(code)));
  expect(guesses.every(({ status }) => status === 401)).toBe(true);
  expect(await db().auditLog.count({ where: { action: "login_no_code" } })).toBe(5);

  // Locked: not even the right code works, nor a forged or edited device cookie.
  expect((await attack(valid[1])).status).toBe(401);
  const [id, expires, signature] = known.cookie.split("=")[1]!.split(".");
  for (const forged of [`${id}.${expires}.${"A".repeat(43)}`, `${id}.${Number(expires) + 1}.${signature}`]) {
    expect((await attack(valid[1], { cookie: `device=${forged}` })).status).toBe(401);
  }
  for (const odd of [["1"], { a: 1 }, 123456, null]) expect((await attack(odd)).status).toBe(400);

  vi.setSystemTime(middle + 2000);
  expect((await signIn(PASSWORD, known)).status).toBe(200);
  const stats = await call("GET", `stats?since=${new Date(0).toISOString()}`);
  expect(stats.data.passwordKnown.ip).toMatch(/^10\.0\.0\./);
  await db().admin.updateMany({ data: { lockedUntil: null } });
  expect((await attack(valid[1])).status).toBe(200);
});

it("only the owner manages admins", async () => {
  const add = (username: string, current = PASSWORD) =>
    call("POST", "admins", { body: { username, password: "clave-para-otro", current } });
  expect((await add("ana", "mala")).status).toBe(400);
  expect((await add("ana")).status).toBe(200);
  expect((await add("ana")).status).toBe(409);
  expect((await add("root")).status).toBe(409);
  const list = await call("GET", "admins");
  expect(list.data.items.map((a: { username: string; owner: boolean }) => [a.username, a.owner])).toEqual(
    [["root", true], ["ana", false]],
  );
  expect(list.text).not.toMatch(/passwordHash|argon2|totpSecret/);

  const ana = list.data.items[1].id;
  const { createSession } = await import("@/lib/session");
  const owner = cookie;
  cookie = `session=${await createSession(ana, "test", null)}`;
  await call("POST", "mailboxes", { body: { alias: "de-ana", visibility: "PRIVATE" } });
  expect((await call("GET", "admins")).status).toBe(404);
  expect((await add("bea", "clave-para-otro")).status).toBe(404);
  const remove = (id: string, current: string) =>
    call("DELETE", "admins/[id]", { id, body: { current } });
  expect((await remove(adminId, "clave-para-otro")).status).toBe(404);

  cookie = owner;
  await seedMessage("mine");
  expect((await remove(adminId, PASSWORD)).status).toBe(400);
  expect((await remove(ana, PASSWORD)).status).toBe(200);
  expect(await db().admin.count()).toBe(1);
  expect((await db().mailbox.findMany()).map((m) => m.localPart)).toEqual(["mine"]);
});

it("creates many addresses and reports what it skipped", async () => {
  await seedMessage("uno");
  const { data } = await call("POST", "mailboxes/bulk", {
    body: { aliases: ["uno", "Dos", "dos", "tres@test.com", "x@otro.com", "a b"], visibility: "PRIVATE" },
  });
  expect(data.created.sort()).toEqual(["dos@test.com", "tres@test.com"]);
  expect(data.existing).toEqual(["uno"]);
  expect(data.invalid).toEqual(["x@otro.com", "a b"]);
  expect((await call("GET", "mailboxes?visibility=PRIVATE")).data.total).toBe(2);
  const many = Array.from({ length: 201 }, (_, i) => `n${i}`);
  expect(
    (await call("POST", "mailboxes/bulk", { body: { aliases: many, visibility: "PUBLIC" } })).status,
  ).toBe(400);
});

it("manages blocked senders", async () => {
  const block = (sender: string) => call("POST", "senders", { body: { sender } });
  expect((await block("Spam@Bad.com")).data.pattern).toBe("spam@bad.com");
  expect((await block("bad.com")).data.pattern).toBe("@bad.com");
  expect((await block("bad.com")).status).toBe(200);
  for (const wrong of ["com", "a b@c.com", "@", ""]) expect((await block(wrong)).status).toBe(400);
  const { data } = await call("GET", "senders");
  expect(data.items).toHaveLength(2);
  expect((await call("DELETE", "senders/[id]", { id: data.items[0].id })).status).toBe(200);
  expect((await call("GET", "senders")).data.items).toHaveLength(1);
});

it("tells about failed sign-ins since the previous visit", async () => {
  const stats = async () =>
    (await call("GET", `stats?since=${new Date(0).toISOString()}`)).data.failedSignIns;
  await signIn("mala");
  await signIn();
  expect(await stats()).toBeNull();
  await signIn("mala");
  await call("POST", "login", { anonymous: true, body: { username: "nadie", password: "x" } });
  await signIn();
  expect(await stats()).toMatchObject({ count: 2, ip: expect.stringMatching(/^10\./) });
  await signIn();
  expect(await stats()).toBeNull();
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
