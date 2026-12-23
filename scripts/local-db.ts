import { existsSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const databaseDir = ".local/db";
const isNew = !existsSync(databaseDir);
const postgres = new EmbeddedPostgres({
  databaseDir,
  user: "postgres",
  password: "postgres",
  port: 5433,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
});

if (isNew) await postgres.initialise();
await postgres.start();
if (isNew) await postgres.createDatabase("mail");
console.log("Local database ready at 127.0.0.1:5433. Press Ctrl+C to stop it.");
setInterval(() => {}, 60_000);
