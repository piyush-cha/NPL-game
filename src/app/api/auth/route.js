import { db } from "@/db";
import { users, sessions } from "@/db/schema";
import { eq, and, gt, or } from "drizzle-orm";
import {
  randomUUID,
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { NextResponse } from "next/server";
import { CHARACTER_TYPES, KITE_DESIGNS, moderateText } from "../../catalog";

export const dynamic = "force-dynamic";

const SESSION_COOKIE = "npl_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const RATE_WINDOW_MS = 1000 * 60 * 15; // 15 minutes
const MAX_AUTH_ATTEMPTS_PER_WINDOW = 25;

const authMem =
  globalThis.__nplAuthMem ??
  (globalThis.__nplAuthMem = {
    usersById: new Map(),
    usersByUsername: new Map(),
    usersByEmail: new Map(),
    sessionsByHash: new Map(),
    rateLimits: new Map(),
  });

function hashToken(rawToken) {
  return createHash("sha256").update(rawToken).digest("hex");
}

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof storedHash !== "string" || typeof password !== "string") {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, "hex");
    const derived = scryptSync(password, salt, expected.length);
    if (expected.length !== derived.length) return false;
    return timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

function getClientIp(req) {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  return req.headers.get("x-real-ip")?.trim().slice(0, 64) || "local";
}

function checkRateLimit(bucketKey, limit = MAX_AUTH_ATTEMPTS_PER_WINDOW) {
  const now = Date.now();
  const entry = authMem.rateLimits.get(bucketKey);
  if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
    authMem.rateLimits.set(bucketKey, { windowStart: now, count: 1 });
    return { allowed: true, retryAfterSec: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((entry.windowStart + RATE_WINDOW_MS - now) / 1000),
    );
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function cleanStr(val, maxLen) {
  return String(val ?? "")
    .trim()
    .slice(0, maxLen);
}

function hex(val, fallback) {
  return typeof val === "string" && /^#[a-f0-9]{6}$/i.test(val)
    ? val
    : fallback;
}

function sanitizeAvatarStyle(raw) {
  if (!raw || typeof raw !== "object") {
    return { color: 0, kite: 0, female: false, long: false, scarf: false, characterType: "young_man" };
  }
  const kiteIdx = Number.isInteger(raw.kite) && raw.kite >= 0 && raw.kite < KITE_DESIGNS.length ? raw.kite : 0;
  const charSpec = CHARACTER_TYPES.find((c) => c.id === raw.characterType);
  const modText = moderateText(raw.customText || "", 24);
  return {
    color: [0, 1, 2, 3, 4].includes(raw.color) ? raw.color : 0,
    kite: kiteIdx,
    female: charSpec ? charSpec.female : !!raw.female,
    long: !!raw.long,
    scarf: !!raw.scarf,
    custom: !!raw.custom,
    paper: hex(raw.paper, "#ff4213"),
    trim: hex(raw.trim, "#ffcc12"),
    characterType: charSpec ? charSpec.id : "young_man",
    outfit: cleanStr(raw.outfit, 20) || undefined,
    skinTone: hex(raw.skinTone, "#b8764c"),
    hairStyle: cleanStr(raw.hairStyle, 20) || undefined,
    hairColor: hex(raw.hairColor, "#1e1b24"),
    facialHair: cleanStr(raw.facialHair, 20) || "none",
    glasses: cleanStr(raw.glasses, 20) || "none",
    headwear: cleanStr(raw.headwear, 20) || "none",
    accessory: cleanStr(raw.accessory, 20) || "scarf",
    footwear: cleanStr(raw.footwear, 20) || "kolhapuri",
    expression: cleanStr(raw.expression, 20) || "smile",
    silhouette: cleanStr(raw.silhouette, 20) || undefined,
    tailStyle: cleanStr(raw.tailStyle, 20) || "ribbon",
    frameStyle: cleanStr(raw.frameStyle, 20) || "bamboo",
    spoolStyle: cleanStr(raw.spoolStyle, 20) || "classic",
    threadColor: cleanStr(raw.threadColor, 20) || "ivory",
    paperFinish: cleanStr(raw.paperFinish, 20) || "matte",
    customText: modText.ok ? modText.text : "",
  };
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email || null,
    avatarStyle: user.avatarStyle || { color: 0, kite: 0 },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function validateUsername(raw) {
  const username = cleanStr(raw, 24).toLowerCase();
  if (!/^[a-z0-9_.-]{3,24}$/.test(username)) {
    return {
      ok: false,
      error: "Username must be 3-24 characters (letters, numbers, _, ., -).",
    };
  }
  return { ok: true, value: username };
}

function validateEmail(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return { ok: true, value: null };
  }
  const email = cleanStr(raw, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please provide a valid email address." };
  }
  return { ok: true, value: email };
}

function validatePassword(raw) {
  if (typeof raw !== "string" || raw.length < 8 || raw.length > 128) {
    return { ok: false, error: "Password must be between 8 and 128 characters." };
  }
  return { ok: true, value: raw };
}

function setSessionCookie(res, req, rawToken) {
  res.cookies.set(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    secure: req.nextUrl.protocol === "https:",
  });
}

function clearSessionCookie(res, req) {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: req.nextUrl.protocol === "https:",
  });
}

function pruneMemorySessions(now) {
  for (const [hash, s] of authMem.sessionsByHash) {
    if (s.expiresAt <= now) authMem.sessionsByHash.delete(hash);
  }
}

async function getSessionUser(rawToken, storageMode) {
  if (!rawToken || typeof rawToken !== "string") return null;
  const now = Date.now();
  const tokenHash = hashToken(rawToken);

  if (storageMode === "postgres" && db) {
    const rows = await db
      .select({
        sessionId: sessions.id,
        expiresAt: sessions.expiresAt,
        user: users,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    if (!rows.length) return null;
    await db
      .update(sessions)
      .set({ lastSeenAt: now })
      .where(eq(sessions.id, rows[0].sessionId));
    return rows[0].user;
  }

  pruneMemorySessions(now);
  const sess = authMem.sessionsByHash.get(tokenHash);
  if (!sess || sess.expiresAt <= now) return null;
  sess.lastSeenAt = now;
  return authMem.usersById.get(sess.userId) || null;
}

async function createSession(userId, req, storageMode) {
  const now = Date.now();
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = now + SESSION_TTL_MS;
  const userAgent = cleanStr(req.headers.get("user-agent") || "", 200) || null;

  if (storageMode === "postgres" && db) {
    await db.insert(sessions).values({
      id: randomUUID(),
      userId,
      tokenHash,
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
      userAgent,
    });
    return rawToken;
  }

  pruneMemorySessions(now);
  authMem.sessionsByHash.set(tokenHash, {
    id: randomUUID(),
    userId,
    tokenHash,
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
    userAgent,
  });
  return rawToken;
}

async function deleteSession(rawToken, storageMode) {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  if (storageMode === "postgres" && db) {
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    return;
  }
  authMem.sessionsByHash.delete(tokenHash);
}

async function handleAuth(action, body, req, storageMode) {
  const rawCookie = req.cookies.get(SESSION_COOKIE)?.value || "";
  const now = Date.now();
  const ip = getClientIp(req);

  if (action === "me") {
    const user = await getSessionUser(rawCookie, storageMode);
    return NextResponse.json({
      authenticated: Boolean(user),
      user: publicUser(user),
      storage: storageMode,
    });
  }

  if (action === "logout") {
    await deleteSession(rawCookie, storageMode);
    const res = NextResponse.json({ ok: true, storage: storageMode });
    clearSessionCookie(res, req);
    return res;
  }

  if (action === "signup") {
    const rl = checkRateLimit(`signup:${ip}`, 15);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
      );
    }

    const uCheck = validateUsername(body.username);
    if (!uCheck.ok) {
      return NextResponse.json({ error: uCheck.error }, { status: 400 });
    }
    const eCheck = validateEmail(body.email);
    if (!eCheck.ok) {
      return NextResponse.json({ error: eCheck.error }, { status: 400 });
    }
    const pCheck = validatePassword(body.password);
    if (!pCheck.ok) {
      return NextResponse.json({ error: pCheck.error }, { status: 400 });
    }

    const username = uCheck.value;
    const email = eCheck.value;
    const displayName = cleanStr(body.displayName || username, 24) || username;
    const passwordHash = hashPassword(pCheck.value);
    const avatarStyle = sanitizeAvatarStyle(body.avatarStyle);

    if (storageMode === "postgres" && db) {
      const existing = await db
        .select({ id: users.id, username: users.username, email: users.email })
        .from(users)
        .where(
          email
            ? or(eq(users.username, username), eq(users.email, email))
            : eq(users.username, username),
        )
        .limit(1);

      if (existing.length > 0) {
        return NextResponse.json(
          { error: "An account with that username or email already exists." },
          { status: 409 },
        );
      }

      const [created] = await db
        .insert(users)
        .values({
          id: randomUUID(),
          username,
          email,
          displayName,
          passwordHash,
          avatarStyle,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const rawToken = await createSession(created.id, req, storageMode);
      const res = NextResponse.json(
        { authenticated: true, user: publicUser(created), storage: storageMode },
        { status: 201 },
      );
      setSessionCookie(res, req, rawToken);
      return res;
    }

    if (
      authMem.usersByUsername.has(username) ||
      (email && authMem.usersByEmail.has(email))
    ) {
      return NextResponse.json(
        { error: "An account with that username or email already exists." },
        { status: 409 },
      );
    }

    const created = {
      id: randomUUID(),
      username,
      email,
      displayName,
      passwordHash,
      avatarStyle,
      createdAt: now,
      updatedAt: now,
    };
    authMem.usersById.set(created.id, created);
    authMem.usersByUsername.set(username, created.id);
    if (email) authMem.usersByEmail.set(email, created.id);

    const rawToken = await createSession(created.id, req, storageMode);
    const res = NextResponse.json(
      { authenticated: true, user: publicUser(created), storage: storageMode },
      { status: 201 },
    );
    setSessionCookie(res, req, rawToken);
    return res;
  }

  if (action === "login") {
    const identifier = cleanStr(body.username || body.email, 120).toLowerCase();
    const ipRl = checkRateLimit(`login:${ip}`, MAX_AUTH_ATTEMPTS_PER_WINDOW);
    const acctRl = checkRateLimit(`login_acct:${identifier}`, 12);
    if (!ipRl.allowed || !acctRl.allowed) {
      const retryAfterSec = Math.max(ipRl.retryAfterSec, acctRl.retryAfterSec);
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
      );
    }

    if (!identifier || typeof body.password !== "string" || !body.password) {
      return NextResponse.json(
        { error: "Username and password are required." },
        { status: 400 },
      );
    }

    let user = null;
    if (storageMode === "postgres" && db) {
      const rows = await db
        .select()
        .from(users)
        .where(or(eq(users.username, identifier), eq(users.email, identifier)))
        .limit(1);
      user = rows[0] || null;
    } else {
      const id =
        authMem.usersByUsername.get(identifier) ||
        authMem.usersByEmail.get(identifier);
      user = id ? authMem.usersById.get(id) || null : null;
    }

    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      return NextResponse.json(
        { error: "Invalid username or password." },
        { status: 401 },
      );
    }

    const rawToken = await createSession(user.id, req, storageMode);
    const res = NextResponse.json({
      authenticated: true,
      user: publicUser(user),
      storage: storageMode,
    });
    setSessionCookie(res, req, rawToken);
    return res;
  }

  if (action === "updateProfile") {
    const user = await getSessionUser(rawCookie, storageMode);
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }

    const nextDisplayName =
      body.displayName !== undefined
        ? cleanStr(body.displayName, 24) || user.displayName
        : user.displayName;
    const nextAvatarStyle =
      body.avatarStyle !== undefined
        ? sanitizeAvatarStyle(body.avatarStyle)
        : user.avatarStyle;

    if (storageMode === "postgres" && db) {
      const [updated] = await db
        .update(users)
        .set({
          displayName: nextDisplayName,
          avatarStyle: nextAvatarStyle,
          updatedAt: now,
        })
        .where(eq(users.id, user.id))
        .returning();
      return NextResponse.json({
        authenticated: true,
        user: publicUser(updated),
        storage: storageMode,
      });
    }

    user.displayName = nextDisplayName;
    user.avatarStyle = nextAvatarStyle;
    user.updatedAt = now;
    return NextResponse.json({
      authenticated: true,
      user: publicUser(user),
      storage: storageMode,
    });
  }

  return NextResponse.json({ error: "Unsupported auth action." }, { status: 400 });
}

export async function GET(req) {
  if (!db) {
    return handleAuth("me", {}, req, "memory");
  }
  try {
    return await handleAuth("me", {}, req, "postgres");
  } catch (err) {
    console.warn("[api/auth] PostgreSQL unavailable, using memory store:", err?.message || err);
    return handleAuth("me", {}, req, "memory-fallback");
  }
}

export async function POST(req) {
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Expected JSON body." }, { status: 415 });
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
  const action = cleanStr(body?.action, 32);
  if (!db) {
    return handleAuth(action, body, req, "memory");
  }
  try {
    return await handleAuth(action, body, req, "postgres");
  } catch (err) {
    console.warn("[api/auth] PostgreSQL unavailable, using memory store:", err?.message || err);
    return handleAuth(action, body, req, "memory-fallback");
  }
}
