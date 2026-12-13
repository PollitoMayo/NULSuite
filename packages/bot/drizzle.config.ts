import type { Config } from "drizzle-kit";

export default {
  schema:  "../shared/src/db/schema.ts",
  out:     "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://devadmin:NULdev@localhost:5432/nul",
  },
} satisfies Config;
