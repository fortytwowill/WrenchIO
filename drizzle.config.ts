import { defineConfig } from "drizzle-kit";
import { loadEnv } from "./server/env.ts";

loadEnv();

export default defineConfig({
  dialect: "postgresql",
  schema: "./server/db/schema.ts",
  out: "./server/drizzle",
  dbCredentials: { url: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL ?? "" },
  // Quartz (the retired Java scheduler), Liquibase bookkeeping and pg-boss are not ours to manage.
  tablesFilter: ["!qrtz_*", "!databasechangelog*"],
});
