import { z } from "zod";
import { localPartSchema } from "@/lib/address";
import { adminRoute } from "@/lib/admin-route";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

const schema = z.object({
  aliases: z.array(z.string().max(320)).min(1).max(200),
  visibility: z.enum(["PUBLIC", "PRIVATE"]),
});

export const POST = adminRoute(schema, async ({ input, adminId, ip }) => {
  const domain = env().MAIL_DOMAIN;
  const valid = new Set<string>();
  const invalid: string[] = [];
  for (const line of input.aliases) {
    const text = line.trim().toLowerCase();
    const alias = text.endsWith(`@${domain}`) ? text.slice(0, -domain.length - 1) : text;
    const parsed = localPartSchema.safeParse(alias);
    if (parsed.success) valid.add(parsed.data);
    else invalid.push(line.trim());
  }

  const rows = await db().mailbox.createManyAndReturn({
    data: [...valid].map((localPart) => ({
      adminId,
      localPart,
      domain,
      visibility: input.visibility,
    })),
    skipDuplicates: true,
    select: { localPart: true },
  });
  const created = rows.map(({ localPart }) => localPart);
  if (created.length) {
    await audit({
      action: "mailbox_bulk_create",
      adminId,
      ip,
      meta: { addresses: created.length, visibility: input.visibility },
    });
  }
  return {
    created: created.map((alias) => `${alias}@${domain}`),
    existing: [...valid].filter((alias) => !created.includes(alias)),
    invalid,
  };
});
