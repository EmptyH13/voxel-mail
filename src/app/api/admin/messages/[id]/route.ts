import { adminRoute, emptySchema, notFound } from "@/lib/admin-route";
import { db } from "@/lib/db";

export const GET = adminRoute(emptySchema, async ({ id }) => {
  const message = await db().message.findUnique({
    where: { id },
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
