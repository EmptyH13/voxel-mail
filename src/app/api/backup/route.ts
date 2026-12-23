import { backupSchema, backupStep } from "@/lib/backup";
import { handleSigned } from "@/lib/signed-route";

export const maxDuration = 60;

export function POST(request: Request) {
  return handleSigned(request, "/api/backup", backupSchema, ({ day, cursor }) =>
    backupStep(day, cursor),
  );
}
