import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import QRCode from "qrcode";
import { db } from "../src/lib/db";
import { env } from "../src/lib/env";
import { provisionAdmin } from "../src/lib/provision-admin";
import { generateTotpSecret, matchTotp, totpUri } from "../src/lib/totp";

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
  const domain = env().MAIL_DOMAIN;
  const username = (await ask("Username: ")).trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,64}$/.test(username)) {
    throw new Error("The username must be 3 to 64 characters: letters, numbers, dots, dashes.");
  }
  const existing = await db().admin.findUnique({ where: { username } });
  if (existing) {
    const answer = await ask(
      "That user already exists. Replace its password and 2FA, and end its sessions? (yes/no): ",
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

  const totpSecret = generateTotpSecret();
  const uri = totpUri(totpSecret, username, `Mail ${domain}`);
  console.log("\nScan this code with your authenticator app:\n");
  console.log(await QRCode.toString(uri, { type: "terminal", small: true }));
  console.log(`Or type the key by hand: ${totpSecret}\n`);

  for (let attempt = 0; attempt < 5; attempt++) {
    const totpStep = matchTotp(totpSecret, (await ask("6-digit code: ")).replace(/\s/g, ""));
    if (totpStep !== null) {
      await provisionAdmin({ username, password, totpSecret, totpStep });
      console.log(`\nDone. Wait for the next code and sign in at /${env().ADMIN_PATH}`);
      return;
    }
    console.log("Wrong code. Also check the clock on your PC and phone.");
  }
  throw new Error("Too many attempts. Nothing was saved.");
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
