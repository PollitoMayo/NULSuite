import { join } from "path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./client.js";

export async function runMigrations(): Promise<void> {
  await migrate(db, { migrationsFolder: join(__dirname, "migrations") });
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log("[DB] Migrations complete.");
      return pool.end();
    })
    .catch((err) => {
      console.error("[DB] Migration failed:", err);
      process.exit(1);
    });
}
