import "server-only";
import { db } from "./db";

const MISS_WINDOW_MS = 15 * 60 * 1000;
const counters = new Map<string, { count: number; resetAt: number }>();

export async function allow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const now = new Date();
  const [current] = await db().rateLimit.updateManyAndReturn({
    where: { key, resetAt: { gt: now } },
    data: { count: { increment: 1 } },
  });
  if (current) return current.count <= limit;

  await db().rateLimit.deleteMany({ where: { resetAt: { lte: now } } });
  const { count } = await db().rateLimit.upsert({
    where: { key },
    create: { key, count: 1, resetAt: new Date(now.getTime() + windowSeconds * 1000) },
    update: { count: { increment: 1 } },
  });
  return count <= limit;
}

// Counts distinct addresses without messages, not requests: waiting for an email has no penalty.
export function countMisses(ip: string): Promise<number> {
  return db().inboxMiss.count({ where: { ip, expiresAt: { gt: new Date() } } });
}

export async function addMiss(ip: string, target: string) {
  const now = Date.now();
  await db().inboxMiss.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
  await db().inboxMiss.createMany({
    data: { ip, target, expiresAt: new Date(now + MISS_WINDOW_MS) },
    skipDuplicates: true,
  });
}

export async function clearMisses(ip: string) {
  await db().inboxMiss.deleteMany({ where: { ip } });
}

// Regular traffic is limited in memory, per site instance, to keep the database free.
export function allowLocal(key: string, limit: number, windowSeconds: number): boolean {
  if (counters.size > 10_000) counters.clear();
  let entry = counters.get(key);
  if (!entry || entry.resetAt <= Date.now()) {
    entry = { count: 0, resetAt: Date.now() + windowSeconds * 1000 };
    counters.set(key, entry);
  }
  return ++entry.count <= limit;
}
