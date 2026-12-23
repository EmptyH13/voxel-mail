import { z } from "zod";
import { adminRoute, emptySchema, HttpError, notFound } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { confirmPassword } from "@/lib/confirm-password";
import { db } from "@/lib/db";
import { provisionAdmin, usernameSchema } from "@/lib/provision-admin";

export const GET = adminRoute(emptySchema, async ({ owner }) => {
  if (!owner) throw notFound();
  const admins = await db().admin.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      username: true,
      owner: true,
      totpEnabledAt: true,
      createdAt: true,
      _count: { select: { mailboxes: true } },
    },
  });
  return {
    items: admins.map(({ _count, totpEnabledAt, ...admin }) => ({
      ...admin,
      twoStep: totpEnabledAt !== null,
      mailboxes: _count.mailboxes,
    })),
  };
});

const schema = z.object({
  username: usernameSchema,
  password: z.string().min(12).max(256),
  current: z.string().min(1).max(256),
});

export const POST = adminRoute(schema, async ({ input, owner, adminId, ip }) => {
  if (!owner) throw notFound();
  await confirmPassword(adminId, input.current);
  const { username, password } = input;
  if (await db().admin.findUnique({ where: { username } })) {
    throw new HttpError(409, "That username already exists.");
  }
  await provisionAdmin({ username, password });
  await audit({ action: "admin_create", adminId, ip, meta: { username } });
});
