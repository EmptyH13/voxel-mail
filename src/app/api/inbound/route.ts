import { inboundSchema, processInbound } from "@/lib/inbound";
import { handleSigned } from "@/lib/signed-route";

export const maxDuration = 60;

export function POST(request: Request) {
  return handleSigned(request, "/api/inbound", inboundSchema, async (data) => ({
    result: await processInbound(data),
  }));
}
