import { z } from "zod";
import { adminRoute, pageSchema } from "@/lib/admin-route";
import { AUDIT_ACTIONS } from "@/lib/audit";
import { db } from "@/lib/db";

const PAGE_SIZE = 25;
const schema = z.object({
  page: pageSchema,
  action: z.enum(Object.keys(AUDIT_ACTIONS) as [string, ...string[]]).optional(),
});

export const GET = adminRoute(schema, async ({ input: { page, action }, adminId }) => {
  // Failed sign-ins with unknown usernames belong to nobody, so every admin sees them.
  const where = {
    AND: [{ OR: [{ adminId }, { adminId: null, action: "login_failed" }] }, { action }],
  };
  const [total, items] = await Promise.all([
    db().auditLog.count({ where }),
    db().auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { admin: { select: { username: true } } },
    }),
  ]);
  return {
    total,
    pageSize: PAGE_SIZE,
    actions: AUDIT_ACTIONS,
    items: items.map(({ admin, ...item }) => ({ ...item, username: admin?.username ?? null })),
  };
});
