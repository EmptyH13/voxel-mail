import { z } from "zod";
import { notFound, respond } from "@/lib/admin-route";
import { challengeSchema, getPublicMessage, guardedInput, recordMiss } from "@/lib/public-inbox";

const schema = z.object({
  address: z.string().trim().toLowerCase().min(1).max(320),
  id: z.uuid(),
  ...challengeSchema,
});

export function POST(request: Request) {
  return respond(async () => {
    const { ip, input } = await guardedInput(request, schema);
    const message = await getPublicMessage(input.address, input.id);
    if (!message) {
      await recordMiss(ip, input.id);
      throw notFound();
    }
    return message;
  });
}
