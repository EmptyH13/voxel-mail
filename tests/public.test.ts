import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startHarness, stopHarness } from "./harness";

const realFetch = globalThis.fetch;
let db: typeof import("@/lib/db").db;
let inbox: typeof import("@/app/api/inbox/route").POST;
let message: typeof import("@/app/api/inbox/message/route").POST;
let attachment: typeof import("@/app/api/inbox/attachments/[id]/route").GET;
let ip = 0;
let turnstileOk = true;

const post = (handler: (r: Request) => Promise<Response>, body: unknown, from = `10.1.0.${++ip}`) =>
  handler(
    new Request("https://web.test/api/inbox", {
      method: "POST",
      headers: { "content-type": "application/json", "x-nf-client-connection-ip": from },
      body: JSON.stringify(body),
    }),
  );

async function seed(alias: string, data: { active?: boolean; visibility?: "PUBLIC" | "PRIVATE" } = {}) {
  return db().mailbox.create({
    data: {
      localPart: alias,
      domain: "test.com",
      ...data,
      messages: {
        create: {
          inboundId: randomUUID(),
          fromAddress: "a@b.com",
          toAddress: `${alias}@test.com`,
          subject: "Hola",
          text: "secreto",
          sizeBytes: 1,
          receivedAt: new Date(),
          attachments: {
            create: {
              filename: "a.pdf",
              contentType: "application/pdf",
              sizeBytes: 1,
              status: "STORED",
              r2Key: randomUUID(),
            },
          },
        },
      },
    },
    include: { messages: { include: { attachments: true } } },
  });
}

beforeAll(async () => {
  await startHarness();
  ({ db } = await import("@/lib/db"));
  inbox = (await import("@/app/api/inbox/route")).POST;
  message = (await import("@/app/api/inbox/message/route")).POST;
  attachment = (await import("@/app/api/inbox/attachments/[id]/route")).GET;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).includes("challenges.cloudflare.com")
      ? Response.json({ success: turnstileOk })
      : realFetch(input, init),
  );
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await db?.().$disconnect();
  await stopHarness();
});
beforeEach(async () => {
  turnstileOk = true;
  await db().mailbox.deleteMany();
});

it("opens a public inbox by alias or full address", async () => {
  await seed("hola");
  for (const address of ["hola", "HOLA@test.com"]) {
    const { messages } = await (await post(inbox, { address })).json();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ subject: "Hola", attachments: 1 });
  }
});

it("missing, private, disabled, empty and invalid addresses look the same", async () => {
  await seed("privada", { visibility: "PRIVATE" });
  await seed("apagada", { active: false });
  await db().mailbox.create({ data: { localPart: "vacia", domain: "test.com" } });
  const answers = new Set<string>();
  for (const address of ["privada", "apagada", "vacia", "nadie", "a b", "hola@otro.com"]) {
    const response = await post(inbox, { address });
    answers.add(`${response.status} ${JSON.stringify([...response.headers])} ${await response.text()}`);
  }
  expect([...answers]).toHaveLength(1);
});

it("a message is only readable from its own public inbox", async () => {
  const hola = await seed("hola");
  await seed("otra");
  const privada = await seed("privada", { visibility: "PRIVATE" });
  const id = hola.messages[0]!.id;
  const ok = await post(message, { address: "hola", id });
  const body = await ok.json();
  expect(body.text).toBe("secreto");
  expect(body).not.toHaveProperty("mailboxId");
  expect((await post(message, { address: "otra", id })).status).toBe(404);
  expect((await post(message, { address: "privada", id: privada.messages[0]!.id })).status).toBe(404);
});

it("attachments of private inboxes cannot be downloaded", async () => {
  const get = (id: string) =>
    attachment(new Request("https://web.test/x", { headers: { "x-nf-client-connection-ip": `10.2.0.${++ip}` } }), {
      params: Promise.resolve({ id }),
    });
  const hola = await seed("hola");
  const privada = await seed("privada", { visibility: "PRIVATE" });
  expect((await get(hola.messages[0]!.attachments[0]!.id)).status).toBe(302);
  expect((await get(privada.messages[0]!.attachments[0]!.id)).status).toBe(404);
  expect((await get("no-es-un-id")).status).toBe(404);
});

it("asks for Turnstile after several different addresses, not for waiting on one", async () => {
  await seed("hola");
  const from = "8.8.8.8";
  for (let i = 0; i < 20; i++) expect((await post(inbox, { address: "espera" }, from)).status).toBe(200);
  for (let i = 0; i < 5; i++) expect((await post(inbox, { address: `x${i}` }, from)).status).toBe(200);
  const blocked = await post(inbox, { address: "hola" }, from);
  expect([blocked.status, (await blocked.json()).error]).toEqual([403, "challenge"]);
  turnstileOk = false;
  expect((await post(inbox, { address: "hola", token: "malo" }, from)).status).toBe(403);
  turnstileOk = true;
  expect((await post(inbox, { address: "hola", token: "bueno" }, from)).status).toBe(200);
  expect((await post(inbox, { address: "hola" }, from)).status).toBe(200);
});

it("limits requests per IP", async () => {
  for (let i = 0; i < 90; i++) await post(inbox, { address: "espera" }, "7.7.7.7");
  expect((await post(inbox, { address: "espera" }, "7.7.7.7")).status).toBe(429);
});

describe("limits stored in the database", () => {
  it("counts parallel attempts and starts again when the window ends", async () => {
    const { allow } = await import("../src/lib/ratelimit");
    const { db } = await import("../src/lib/db");
    await allow("parallel", 5, 60);
    const results = await Promise.all(Array.from({ length: 9 }, () => allow("parallel", 5, 60)));
    expect(results.filter(Boolean)).toHaveLength(4);
    await db().rateLimit.update({ where: { key: "parallel" }, data: { resetAt: new Date(0) } });
    expect(await allow("parallel", 5, 60)).toBe(true);
  });

  it("forgets old misses", async () => {
    const { addMiss, countMisses } = await import("../src/lib/ratelimit");
    const { db } = await import("../src/lib/db");
    await addMiss("203.0.113.99", "a");
    await addMiss("203.0.113.99", "a");
    await addMiss("203.0.113.99", "b");
    expect(await countMisses("203.0.113.99")).toBe(2);
    await db().inboxMiss.updateMany({
      where: { ip: "203.0.113.99" },
      data: { expiresAt: new Date(0) },
    });
    await addMiss("203.0.113.99", "a");
    expect(await countMisses("203.0.113.99")).toBe(1);
  });
});
