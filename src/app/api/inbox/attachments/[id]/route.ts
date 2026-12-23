import { z } from "zod";
import { notFound, respond } from "@/lib/admin-route";
import { getPublicAttachment, limitRequests } from "@/lib/public-inbox";
import { presignDownload } from "@/lib/r2";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    limitRequests(request);
    const id = z.uuid().safeParse((await params).id);
    const attachment = id.success ? await getPublicAttachment(id.data) : null;
    if (!attachment?.r2Key) throw notFound();
    const location = await presignDownload(
      attachment.r2Key,
      attachment.filename,
      attachment.contentType,
    );
    return new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
  });
}
