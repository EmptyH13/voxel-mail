import { checkBackup, restoreBackup } from "../src/lib/backup";
import { db } from "../src/lib/db";

async function main() {
  const [command, day = ""] = process.argv.slice(2);
  if (command === "list") {
    console.table(await db().backup.findMany({ orderBy: { day: "desc" }, take: 14 }));
  } else if (command === "check" && day) {
    console.log("Readable. It holds:", await checkBackup(day));
  } else if (command === "restore" && day) {
    console.log("Added what was missing:", await restoreBackup(day));
  } else {
    console.log("Usage: npm run backup -- list | check <YYYY-MM-DD> | restore <YYYY-MM-DD>");
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
