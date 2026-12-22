import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsPostgresqlDb?: NodePgDatabase<typeof schema>;
};

export const pool: Pool | null = databaseUrl
  ? (globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 2500,
    }))
  : null;

export const db: NodePgDatabase<typeof schema> | null = pool
  ? (globalForDb.__arenaNextJsPostgresqlDb ?? drizzle(pool, { schema }))
  : null;

export const isDatabaseConfigured = Boolean(databaseUrl);

if (process.env.NODE_ENV !== "production") {
  if (pool) globalForDb.__arenaNextJsPostgresqlPool = pool;
  if (db) globalForDb.__arenaNextJsPostgresqlDb = db;
}
