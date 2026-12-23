import { adminRoute, emptySchema, notFound } from "@/lib/admin-route";
import { db } from "@/lib/db";
import { presignDownload } from "@/lib/r2";

export const GET = adminRoute(emptySchema, async ({ id, adminId }) => {
  const attachment = await db().attachment.findFirst({
    where: { id, message: { mailbox: { adminId } } },
  });
  if (!attachment?.r2Key) throw notFound();
  const location = await presignDownload(
    attachment.r2Key,
    attachment.filename,
    attachment.contentType,
  );
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
});
