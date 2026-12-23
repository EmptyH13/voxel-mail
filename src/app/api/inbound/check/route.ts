import { checkSchema, findReceivingMailbox } from "@/lib/inbound";
import { handleSigned } from "@/lib/signed-route";

export function POST(request: Request) {
  return handleSigned(request, "/api/inbound/check", checkSchema, async ({ to }) => ({
    accept: (await findReceivingMailbox(to)) !== null,
  }));
}
