import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { db } from "../src/lib/db";
import { env } from "../src/lib/env";
import { provisionAdmin } from "../src/lib/provision-admin";

let muted = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!muted) process.stdout.write(chunk);
    done();
  },
});
const terminal = createInterface({
  input: process.stdin,
  output,
  terminal: process.stdin.isTTY ?? false,
});
const lines = terminal[Symbol.asyncIterator]();

async function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question);
  muted = hidden;
  const { value, done } = await lines.next();
  muted = false;
  if (hidden) process.stdout.write("\n");
  if (done) throw new Error("Cancelled.");
  return value;
}

async function main() {
  const username = (await ask("Username: ")).trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,64}$/.test(username)) {
    throw new Error("The username must be 3 to 64 characters: letters, numbers, dots, dashes.");
  }
  const existing = await db().admin.findUnique({ where: { username } });
  if (existing) {
    const answer = await ask(
      "That user already exists. Replace its password and end its sessions? (yes/no): ",
    );
    if (!/^y(es)?$/i.test(answer.trim())) throw new Error("Nothing changed.");
  }

  const password = await ask("Password (at least 12 characters, hidden while typing): ", true);
  if (password.length < 12 || password.length > 256) {
    throw new Error("The password must be 12 to 256 characters.");
  }
  if ((await ask("Repeat the password: ", true)) !== password) {
    throw new Error("The passwords do not match.");
  }

  await provisionAdmin({ username, password });
  console.log(`\nDone. Sign in at /${env().ADMIN_PATH}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    terminal.close();
    await db().$disconnect();
  });
