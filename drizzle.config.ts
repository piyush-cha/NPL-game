import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Load .env.local first (Next.js convention), then fall back to .env and the
// ambient process environment. Never commit real DATABASE_URL values.
config({ path: ".env.local" });
config({ path: ".env" });

// Usage: npm run db:generate  (create SQL migration)
//        npm run db:migrate   (apply migrations to DATABASE_URL)
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL || "",
  },
});
