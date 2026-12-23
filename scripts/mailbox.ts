import { localPartSchema } from "../src/lib/address";
import { db } from "../src/lib/db";
import { env } from "../src/lib/env";

async function main() {
  const [command, alias, username] = process.argv.slice(2);
  const domain = env().MAIL_DOMAIN;

  if (command === "create" && alias) {
    const localPart = localPartSchema.parse(alias);
    const owners = await db().admin.findMany({ where: { username }, select: { id: true } });
    if (owners.length !== 1) throw new Error("Say which admin owns it: create <alias> <username>");
    const adminId = owners[0]!.id;
    await db().mailbox.upsert({
      where: { localPart_domain: { localPart, domain } },
      create: { adminId, localPart, domain },
      update: {},
    });
    console.log(`Ready: ${localPart}@${domain}`);
  } else if (command === "list") {
    const mailboxes = await db().mailbox.findMany({
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { messages: true } } },
    });
    console.table(
      mailboxes.map((m) => ({
        address: `${m.localPart}@${m.domain}`,
        visibility: m.visibility,
        active: m.active,
        messages: m._count.messages,
      })),
    );
  } else if (command === "messages" && alias) {
    const messages = await db().message.findMany({
      where: { mailbox: { localPart: localPartSchema.parse(alias), domain } },
      orderBy: { receivedAt: "desc" },
      take: 20,
      include: { attachments: { select: { filename: true, status: true } } },
    });
    for (const m of messages) {
      const files = m.attachments.map((a) => `${a.filename} [${a.status}]`).join(", ");
      console.log(`${m.receivedAt.toISOString()}  ${m.fromAddress}  ${m.subject}  ${files}`);
    }
    if (!messages.length) console.log("No messages.");
  } else {
    console.log("Usage: npm run mailbox -- create <alias> [username] | list | messages <alias>");
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
