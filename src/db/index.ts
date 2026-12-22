import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;

function buildPoolConfig(rawUrl: string): PoolConfig {
  const m = rawUrl.match(
    /^postgres(?:ql)?:\/\/([^:]+):(.+)@([^@/:]+):(\d+)\/([^?]+)(?:\?(.*))?$/,
  );
  if (m) {
    const [, user, password, host, port, database] = m;
    const isSupabase =
      host.endsWith(".supabase.co") || host.endsWith(".supabase.com");
    return {
      user,
      password,
      host,
      port: Number(port),
      database,
      ssl: isSupabase ? { rejectUnauthorized: false } : undefined,
      connectionTimeoutMillis: 6000,
    };
  }
  return {
    connectionString: rawUrl,
    connectionTimeoutMillis: 6000,
  };
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsPostgresqlDb?: NodePgDatabase<typeof schema>;
};

export const pool: Pool | null = databaseUrl
  ? (globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool(buildPoolConfig(databaseUrl)))
  : null;

export const db: NodePgDatabase<typeof schema> | null = pool
  ? (globalForDb.__arenaNextJsPostgresqlDb ?? drizzle(pool, { schema }))
  : null;

export const isDatabaseConfigured = Boolean(databaseUrl);

if (process.env.NODE_ENV !== "production") {
  if (pool) globalForDb.__arenaNextJsPostgresqlPool = pool;
  if (db) globalForDb.__arenaNextJsPostgresqlDb = db;
}
