import { adminRoute, emptySchema, notFound } from "@/lib/admin-route";
import { db } from "@/lib/db";

export const GET = adminRoute(emptySchema, async ({ id, adminId }) => {
  const message = await db().message.findFirst({
    where: { id, mailbox: { adminId } },
    omit: { inboundId: true },
    include: {
      attachments: {
        select: { id: true, filename: true, contentType: true, sizeBytes: true, status: true },
      },
    },
  });
  if (!message) throw notFound();
  return message;
});
