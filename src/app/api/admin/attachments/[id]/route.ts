import { adminRoute, emptySchema, notFound } from "@/lib/admin-route";
import { db } from "@/lib/db";
import { presignDownload } from "@/lib/r2";

export const GET = adminRoute(emptySchema, async ({ id }) => {
  const attachment = await db().attachment.findUnique({ where: { id } });
  if (!attachment?.r2Key) throw notFound();
  const location = await presignDownload(
    attachment.r2Key,
    attachment.filename,
    attachment.contentType,
  );
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
});
