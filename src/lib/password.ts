import "server-only";
import { hash, verify } from "@node-rs/argon2";

// The library uses Argon2id by default.
const OPTIONS = { memoryCost: 65_536, timeCost: 3, parallelism: 1 };
let dummyHash: Promise<string> | undefined;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(stored: string | undefined, password: string) {
  dummyHash ??= hashPassword("no-user");
  const valid = await verify(stored ?? (await dummyHash), password);
  return stored !== undefined && valid;
}
