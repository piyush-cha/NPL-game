import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const base = {
    ok: true,
    timestamp: Date.now(),
    uptimeSeconds: Math.floor(process.uptime()),
    identity: "anonymous-guest-httpOnly-cookie",
    realtime: "http-poll-authoritative",
  };

  if (!db) {
    return Response.json({
      ...base,
      ok: false,
      storage: "unconfigured",
      message: "DATABASE_URL is not configured — progress cannot be saved.",
    });
  }

  try {
    await db.execute(sql`select 1`);
    return Response.json({
      ...base,
      storage: "postgres",
    });
  } catch {
    return Response.json(
      {
        ...base,
        ok: false,
        storage: "unavailable",
        message: "PostgreSQL is configured but not reachable.",
      },
      { status: 503 },
    );
  }
}
