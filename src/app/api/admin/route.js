import { NextResponse } from "next/server";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { users, sessions, pilots, locations, matches } from "@/db/schema";
import { eq, gt, desc, sql } from "drizzle-orm";
import {
  createSupabaseServerClient,
  isAdminEmail,
} from "@/lib/supabase/server";
import {
  BUILTIN_LOCATIONS,
  LOCATION_ENV_TYPES,
  mergeLocationRegistry,
  validateLocationInput,
} from "../../locations";

export const dynamic = "force-dynamic";

const modStore =
  globalThis.__nplModerationStore ??
  (globalThis.__nplModerationStore = {
    reports: [],
    auditLogs: [],
    bannedUserIds: new Map(),
  });

const BUILTIN_IDS = BUILTIN_LOCATIONS.map((l) => l.id);

function adminKeyValid(req) {
  const expected = process.env.LOCATION_ADMIN_KEY || "";
  // Refuse short/empty keys so the header path can never be trivially guessed.
  if (expected.length < 12) return false;
  const provided = req.headers.get("x-admin-key") || "";
  if (!provided) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

async function resolveAdminIdentity(req) {
  // 1. Server-configured management key (for location management when no
  //    Supabase/OAuth admin session is configured).
  if (adminKeyValid(req)) {
    return { email: "admin-key", source: "admin-key" };
  }

  // 2. Supabase Auth session if configured
  try {
    const sb = await createSupabaseServerClient();
    if (sb) {
      const { data } = await sb.auth.getUser();
      if (data?.user?.email && isAdminEmail(data.user.email)) {
        return { email: data.user.email, source: "supabase" };
      }
    }
  } catch {
    // Supabase not configured/reachable — continue with local session check.
  }

  // 3. Local /api/auth HttpOnly session cookie against ADMIN_EMAILS
  const rawToken = req.cookies.get("npl_session")?.value;
  if (!rawToken) return null;
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const now = Date.now();

  if (db) {
    try {
      const [row] = await db
        .select({ email: users.email })
        .from(sessions)
        .innerJoin(users, eq(sessions.userId, users.id))
        .where(eq(sessions.tokenHash, tokenHash));
      if (row?.email && isAdminEmail(row.email)) {
        return { email: row.email, source: "postgres-session" };
      }
    } catch {
      // fall through to memory check
    }
  }

  const authMem = globalThis.__nplAuthMem;
  if (authMem) {
    const sess = authMem.sessionsByHash.get(tokenHash);
    if (sess && sess.expiresAt > now) {
      const u = authMem.usersById.get(sess.userId);
      if (u?.email && isAdminEmail(u.email)) {
        return { email: u.email, source: "memory-session" };
      }
    }
  }
  return null;
}

function normalizeLocationRow(row) {
  return {
    id: row.id,
    name: row.name,
    lat: Number(row.lat),
    lng: Number(row.lng),
    envType: row.envType ?? row.env_type,
    landmark: row.landmark,
    landmarkLabel: row.landmarkLabel ?? row.landmark_label,
    metro: row.metro,
    zone: row.zone,
    seed: row.seed,
    playable: row.playable !== false,
    source: "custom",
    createdAt: Number(row.createdAt ?? row.created_at ?? 0) || null,
    updatedAt: Number(row.updatedAt ?? row.updated_at ?? 0) || null,
  };
}

async function loadCustomLocationRows() {
  if (!db) return { rows: [], error: "DATABASE_URL is not configured." };
  try {
    const rows = await db
      .select()
      .from(locations)
      .orderBy(desc(locations.updatedAt));
    return { rows: rows.map(normalizeLocationRow), error: "" };
  } catch (err) {
    console.error("[api/admin] location read error:", err?.message || err);
    return { rows: [], error: "PostgreSQL is unavailable right now." };
  }
}

async function locationsPayload() {
  const { rows, error } = await loadCustomLocationRows();
  const registry = mergeLocationRegistry(rows);
  return {
    builtins: BUILTIN_LOCATIONS.map((l) => ({
      id: l.id,
      name: l.name,
      lat: l.lat,
      lng: l.lng,
      envType: l.envType,
      landmark: l.landmark,
      landmarkLabel: l.landmarkLabel,
      metro: l.metro,
      zone: l.zone,
      source: "builtin",
    })),
    custom: rows,
    playableCount: registry.length,
    customPlayable: registry.filter((l) => l.source === "custom").length,
    envTypes: Object.entries(LOCATION_ENV_TYPES).map(([id, v]) => ({
      id,
      label: v.label,
      desc: v.desc,
    })),
    storage: db ? "postgres" : "unconfigured",
    error,
  };
}

async function collectMetrics() {
  const now = Date.now();
  const out = {
    storage: db ? "postgres" : "unconfigured",
    dbAvailable: false,
    totalRegisteredUsers: 0,
    activeSessions: 0,
    totalPilots: 0,
    onlineCount: 0,
    activeRoomCount: 0,
    onlinePlayers: [],
    topPilots: [],
    recentMatches: 0,
    reports: modStore.reports.slice(0, 100),
    auditLogs: modStore.auditLogs.slice(0, 100),
    users: [],
  };
  if (!db) return out;
  try {
    const [userCount] = await db
      .select({ count: sql`count(*)::int` })
      .from(users);
    const [pilotCount] = await db
      .select({ count: sql`count(*)::int` })
      .from(pilots);
    const [matchCount] = await db
      .select({ count: sql`count(*)::int` })
      .from(matches);
    const onlineRows = await db
      .select({
        id: pilots.id,
        name: pilots.name,
        title: pilots.title,
        room: pilots.room,
        score: pilots.score,
        seen: pilots.seen,
      })
      .from(pilots)
      .where(gt(pilots.seen, now - 8000))
      .limit(100);
    const topRows = await db
      .select({
        id: pilots.id,
        name: pilots.name,
        title: pilots.title,
        points: pilots.points,
        coins: pilots.coins,
        seen: pilots.seen,
      })
      .from(pilots)
      .orderBy(desc(pilots.points))
      .limit(10);
    const rooms = new Set();
    const onlinePlayers = [];
    for (const r of onlineRows) {
      if (!r.room) continue;
      rooms.add(r.room);
      onlinePlayers.push({
        id: r.id,
        name: r.title ? `${r.title} ${r.name}` : r.name,
        room: r.room,
        score: r.score || 0,
        lastSeenMsAgo: Math.max(0, now - Number(r.seen || 0)),
      });
    }
    out.dbAvailable = true;
    out.totalRegisteredUsers = Number(userCount?.count || 0);
    out.totalPilots = Number(pilotCount?.count || 0);
    out.recentMatches = Number(matchCount?.count || 0);
    out.onlinePlayers = onlinePlayers;
    out.topPilots = topRows.map((r) => ({
      id: r.id,
      name: r.name,
      title: r.title,
      displayName: r.title ? `${r.title} ${r.name}` : r.name,
      points: r.points,
      coins: r.coins,
    }));
    out.onlineCount = onlinePlayers.length;
    out.activeRoomCount = rooms.size;
  } catch (err) {
    console.error("[api/admin] metrics error:", err?.message || err);
    out.dbAvailable = false;
  }
  return out;
}

export async function GET(req) {
  const admin = await resolveAdminIdentity(req);
  if (!admin) {
    return NextResponse.json(
      { error: "Forbidden: administrator verification required." },
      { status: 403 },
    );
  }

  const [metrics, locationData] = await Promise.all([
    collectMetrics(),
    locationsPayload(),
  ]);

  return NextResponse.json({
    ok: true,
    admin: admin.email,
    source: admin.source,
    ...metrics,
    locations: locationData,
  });
}

export async function POST(req) {
  const admin = await resolveAdminIdentity(req);
  if (!admin) {
    return NextResponse.json(
      { error: "Forbidden: administrator verification required." },
      { status: 403 },
    );
  }

  const body = await req.json().catch(() => ({}));
  const { action, targetId, note = "" } = body || {};
  const now = Date.now();

  if (action === "location_save") {
    const raw = body.location && typeof body.location === "object" ? body.location : body;
    const builtinIds = BUILTIN_IDS;
    const checked = validateLocationInput(raw, { builtinIds });
    if (!checked.ok) {
      return NextResponse.json(
        { code: "INVALID_LOCATION", error: checked.reason },
        { status: 400 },
      );
    }
    if (!db) {
      return NextResponse.json(
        {
          code: "DB_UNAVAILABLE",
          error: "DATABASE_URL is not configured — location was not saved.",
        },
        { status: 503 },
      );
    }
    const loc = checked.location;
    try {
      const existing = await db.select().from(locations);
      const collision = existing.find(
        (r) =>
          r.id !== loc.id &&
          r.name.trim().toLowerCase() === loc.name.trim().toLowerCase(),
      );
      if (collision) {
        return NextResponse.json(
          {
            code: "DUPLICATE_LOCATION",
            error: `Another custom location already uses the name "${loc.name}".`,
          },
          { status: 409 },
        );
      }
      const builtinName = BUILTIN_LOCATIONS.find(
        (l) => l.name.trim().toLowerCase() === loc.name.trim().toLowerCase(),
      );
      if (builtinName) {
        return NextResponse.json(
          {
            code: "DUPLICATE_LOCATION",
            error: `"${builtinName.name}" is already a built-in location. Edit the name or add a new neighbourhood.`,
          },
          { status: 409 },
        );
      }
    } catch (err) {
      console.error("[api/admin] location save precheck error:", err?.message || err);
      return NextResponse.json(
        {
          code: "DB_UNAVAILABLE",
          error: "PostgreSQL is unavailable — location was not saved.",
        },
        { status: 503 },
      );
    }

    const row = {
      id: loc.id,
      name: loc.name,
      lat: String(loc.lat),
      lng: String(loc.lng),
      envType: loc.envType,
      landmark: loc.landmark,
      landmarkLabel: loc.landmarkLabel,
      metro: loc.metro,
      zone: loc.zone,
      seed: loc.playable ? loc.seed : 0,
      playable: loc.playable !== false,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await db
        .insert(locations)
        .values(row)
        .onConflictDoUpdate({
          target: locations.id,
          set: {
            name: row.name,
            lat: row.lat,
            lng: row.lng,
            envType: row.envType,
            landmark: row.landmark,
            landmarkLabel: row.landmarkLabel,
            metro: row.metro,
            zone: row.zone,
            seed: row.seed,
            playable: row.playable,
            updatedAt: now,
          },
        });
    } catch (err) {
      console.error("[api/admin] location save error:", err?.message || err);
      return NextResponse.json(
        {
          code: "DB_UNAVAILABLE",
          error: "PostgreSQL is unavailable — location was not saved.",
        },
        { status: 503 },
      );
    }
    modStore.auditLogs.unshift({
      id: randomUUID(),
      adminEmail: admin.email,
      action: "location_save",
      targetId: loc.id,
      note: `${loc.name} (${loc.envType})${loc.playable ? "" : " [disabled]"}`.slice(0, 200),
      createdAt: now,
    });
    if (modStore.auditLogs.length > 500) modStore.auditLogs.pop();
    return NextResponse.json({
      ok: true,
      saved: loc,
      locations: await locationsPayload(),
    });
  }

  if (action === "location_delete") {
    const id = String(targetId || body.id || "")
      .trim()
      .toLowerCase();
    if (!id) {
      return NextResponse.json(
        { code: "INVALID_LOCATION", error: "Location id is required." },
        { status: 400 },
      );
    }
    if (BUILTIN_IDS.includes(id)) {
      return NextResponse.json(
        {
          code: "INVALID_LOCATION",
          error: "Built-in locations cannot be deleted; disable or edit custom locations only.",
        },
        { status: 400 },
      );
    }
    if (!db) {
      return NextResponse.json(
        {
          code: "DB_UNAVAILABLE",
          error: "DATABASE_URL is not configured — nothing was deleted.",
        },
        { status: 503 },
      );
    }
    try {
      const deleted = await db
        .delete(locations)
        .where(eq(locations.id, id))
        .returning({ id: locations.id });
      if (!deleted.length) {
        return NextResponse.json(
          { code: "NOT_FOUND", error: "Custom location not found." },
          { status: 404 },
        );
      }
    } catch (err) {
      console.error("[api/admin] location delete error:", err?.message || err);
      return NextResponse.json(
        {
          code: "DB_UNAVAILABLE",
          error: "PostgreSQL is unavailable — nothing was deleted.",
        },
        { status: 503 },
      );
    }
    modStore.auditLogs.unshift({
      id: randomUUID(),
      adminEmail: admin.email,
      action: "location_delete",
      targetId: id,
      note: "Deleted custom location",
      createdAt: now,
    });
    if (modStore.auditLogs.length > 500) modStore.auditLogs.pop();
    return NextResponse.json({
      ok: true,
      deleted: id,
      locations: await locationsPayload(),
    });
  }

  if (
    action === "resolve_report" ||
    action === "dismiss_report" ||
    action === "ban_user" ||
    action === "unban_user"
  ) {
    if (action === "resolve_report" || action === "dismiss_report") {
      const r = modStore.reports.find((item) => item.id === targetId);
      if (!r) {
        return NextResponse.json({ error: "Report not found" }, { status: 404 });
      }
      r.status = action === "resolve_report" ? "resolved" : "dismissed";
      r.resolutionNote = String(note).slice(0, 200);
      r.updatedAt = now;
    } else if (action === "ban_user") {
      modStore.bannedUserIds.set(String(targetId), {
        reason: String(note || "Moderation action").slice(0, 200),
        at: now,
      });
    } else {
      modStore.bannedUserIds.delete(String(targetId));
    }

    modStore.auditLogs.unshift({
      id: randomUUID(),
      adminEmail: admin.email,
      action,
      targetId: String(targetId || ""),
      note: String(note || "").slice(0, 200),
      createdAt: now,
    });
    if (modStore.auditLogs.length > 500) modStore.auditLogs.pop();

    return NextResponse.json({
      ok: true,
      ...(await collectMetrics()),
      locations: await locationsPayload(),
    });
  }

  return NextResponse.json(
    { code: "UNKNOWN_ACTION", error: "Unknown admin action." },
    { status: 400 },
  );
}
