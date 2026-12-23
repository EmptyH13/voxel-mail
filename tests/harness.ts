import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "pg";
import { inject } from "vitest";

export const SECRET = "testing-".repeat(6);
export const objects = new Map<
  string,
  { body: Buffer; meta?: Record<string, string>; uploaded: Date }
>();
export const r2State = { down: false };

let r2: Server | undefined;

async function createDatabase(): Promise<string> {
  const server = inject("postgresUrl");
  const name = `test_${randomBytes(6).toString("hex")}`;
  const admin = new Client({ connectionString: `${server}/postgres` });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();

  const client = new Client({ connectionString: `${server}/${name}` });
  await client.connect();
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  const folders = readdirSync(migrations, { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const folder of folders.map((entry) => entry.name).sort()) {
    await client.query(readFileSync(new URL(`${folder}/migration.sql`, migrations), "utf8"));
  }
  await client.end();
  return `${server}/${name}`;
}

async function startR2(): Promise<string> {
  r2 = createServer((request, response) => {
    const key = decodeURIComponent(request.url!.split("?")[0]!.replace("/bucket/", ""));
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      if (r2State.down) return void response.writeHead(403).end();
      if (request.method === "PUT") {
        objects.set(key, { body: Buffer.concat(chunks), uploaded: new Date() });
        response.end();
      } else if (request.method === "DELETE") {
        objects.delete(key);
        response.writeHead(204).end();
      } else {
        const object = objects.get(key);
        response.writeHead(object ? 200 : 404).end(object?.body);
      }
    });
  });
  await new Promise<void>((resolve) => r2!.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(r2.address() as AddressInfo).port}`;
}

export async function startHarness() {
  Object.assign(process.env, {
    DATABASE_URL: await createDatabase(),
    MAIL_DOMAIN: "test.com",
    INBOUND_HMAC_SECRET: SECRET,
    R2_ENDPOINT: await startR2(),
    R2_ACCESS_KEY_ID: "id",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET: "bucket",
    ADMIN_PATH: "test-panel",
    ENCRYPTION_KEY: "ab".repeat(32),
  });
}

export async function stopHarness() {
  r2?.close();
}
