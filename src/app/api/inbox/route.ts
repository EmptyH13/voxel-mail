import { z } from "zod";
import { respond } from "@/lib/admin-route";
import {
  challengeSchema,
  guardedInput,
  limitOpenings,
  listPublicMessages,
  recordMiss,
} from "@/lib/public-inbox";

const schema = z.object({
  address: z.string().trim().toLowerCase().min(1).max(320),
  ...challengeSchema,
});

export function POST(request: Request) {
  return respond(async () => {
    const { ip, input } = await guardedInput(request, schema);
    await limitOpenings(ip, input.address);
    const messages = await listPublicMessages(input.address);
    if (!messages.length) await recordMiss(ip, input.address);
    return { messages };
  });
}
