import { db } from "@/db";
import {
  pilots as p,
  matches as m,
  matchResults as mr,
  playerStats as ps,
  coinTransactions as ct,
  locations as locTable,
} from "@/db/schema";
import { eq, and, gt, desc, sql } from "drizzle-orm";
import { randomUUID, createHash, randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import {
  bot,
  dist,
  range,
  checkThreadContact,
  COMBAT_CONFIG,
  roofs,
  modes,
  roundDurations,
} from "../../rules";
import {
  CHARACTER_TYPES,
  KITE_DESIGNS,
  moderateText,
  PLAYER_TITLES,
  validateDisplayName,
  normalizeTitle,
  formatDisplayName,
  pickStyleOption,
} from "../../catalog";
import {
  BUILTIN_LOCATIONS,
  LOCATION_ENV_TYPES,
  mergeLocationRegistry,
  validateLocationInput,
} from "../../locations";

export const dynamic = "force-dynamic";

const MIN_CUT_DURATION_MS = 900;
const CUT_SESSION_TTL_MS = 1800;
const CUT_COOLDOWN_MS = COMBAT_CONFIG?.CUT_COOLDOWN_MS ?? 2300;
const BOT_PRESSURE_MS = COMBAT_CONFIG?.BOT_PRESSURE_MS ?? 7500;
const VICTIM_IMMUNITY_MS = 5000;
const ACTIVE_PEER_WINDOW_MS = 5000;
const ROOM_PRUNE_WINDOW_MS = 30000;
const MAX_PLAY_REQ_PER_SEC = 30;

// Room-code registry (process-local, same scope as the other realtime stores).
const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ROOM_CODE_LEN = 6;
const ROOM_TTL_MS = 20 * 60 * 1000;
const ROOM_TOMBSTONE_TTL_MS = 60 * 60 * 1000;
const ROOM_MAX_PLAYERS = 8;
const MATCH_RESET_GRACE_MS = 12000;
const RESULT_FREEZE_GRACE_MS = 250;
const BOT_MODES = [0, 3];
const BOT_META = [
  { id: "bot0", name: "Raju • BOT", isBot: true },
  { id: "bot1", name: "Neha • BOT", isBot: true },
];

const clean = (s, n) =>
  String(s ?? "")
    .trim()
    .slice(0, n);
const hex = (s, f) =>
  typeof s === "string" && /^#[a-f0-9]{6}$/i.test(s) ? s : f;
const validVec3 = (v) =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((x) => Number.isFinite(x) && Math.abs(x) < 600);

function sanitizeStyle(raw, points) {
  const s = raw && typeof raw === "object" ? raw : {};
  const kiteIdx =
    Number.isInteger(s.kite) && s.kite >= 0 && s.kite < KITE_DESIGNS.length
      ? s.kite
      : 0;
  const charSpec =
    CHARACTER_TYPES.find((c) => c.id === s.characterType) ||
    CHARACTER_TYPES.find((c) => c.id === "young_man");
  const modText = moderateText(s.customText || "", 24);
  const design = KITE_DESIGNS[kiteIdx] || KITE_DESIGNS[0];
  return {
    color: [0, 1, 2, 3, 4].includes(s.color) && (s.color < 4 || points >= 300) ? s.color : 0,
    kite: kiteIdx === 3 && points < 200 ? 0 : kiteIdx,
    female: charSpec.female,
    long: !!s.long,
    scarf: !!s.scarf,
    custom: !!s.custom,
    paper: hex(s.paper, "#ff4213"),
    trim: hex(s.trim, "#ffcc12"),
    characterType: charSpec.id,
    outfit: pickStyleOption("outfit", s.outfit, charSpec.defaultOutfit || "kurta"),
    skinTone: hex(s.skinTone, "#b8764c"),
    hairStyle: pickStyleOption(
      "hairStyle",
      s.hairStyle,
      charSpec.defaultHair || (charSpec.female ? "long" : "short"),
    ),
    hairColor: hex(s.hairColor, charSpec.age === "elder" ? "#c8ccd4" : "#1e1b24"),
    facialHair: pickStyleOption("facialHair", s.facialHair, "none"),
    glasses: pickStyleOption("glasses", s.glasses, "none"),
    headwear: pickStyleOption("headwear", s.headwear, charSpec.defaultHeadwear || "none"),
    accessory: pickStyleOption("accessory", s.accessory, "scarf"),
    footwear: pickStyleOption("footwear", s.footwear, "kolhapuri"),
    expression: pickStyleOption("expression", s.expression, "smile"),
    silhouette: pickStyleOption("silhouette", s.silhouette, design.silhouette || "traditional"),
    tailStyle: pickStyleOption("tailStyle", s.tailStyle, "ribbon"),
    frameStyle: pickStyleOption("frameStyle", s.frameStyle, "bamboo"),
    spoolStyle: pickStyleOption("spoolStyle", s.spoolStyle, "classic"),
    threadColor: pickStyleOption("threadColor", s.threadColor, "ivory"),
    paperFinish: pickStyleOption("paperFinish", s.paperFinish, "matte"),
    customText: modText.ok ? modText.text : "",
  };
}

// ---------------------------------------------------------------------------
// Process-local stores (fallback when DATABASE_URL is absent, plus realtime
// ephemeral state: cut sessions, rate limits, match clocks, results, rooms).
// ---------------------------------------------------------------------------
const mem =
  globalThis.__nplMemStore ??
  (globalThis.__nplMemStore = { byToken: new Map(), byId: new Map() });
const cutSessions =
  globalThis.__nplCutSessions ?? (globalThis.__nplCutSessions = new Map());
const playRate =
  globalThis.__nplPlayRate ?? (globalThis.__nplPlayRate = new Map());
const matchClocks =
  globalThis.__nplMatchClocks ?? (globalThis.__nplMatchClocks = new Map());
const matchState =
  globalThis.__nplMatchState ??
  (globalThis.__nplMatchState = {
    participants: new Map(),
    results: new Map(),
    rewards: new Map(),
  });
if (!matchState.rewards) matchState.rewards = new Map();
const roomStore =
  globalThis.__nplRoomStore ??
  (globalThis.__nplRoomStore = { byCode: new Map(), tombstones: new Map() });
const customLocations =
  globalThis.__nplCustomLocations ??
  (globalThis.__nplCustomLocations = { rows: [] });

// ---------------------------------------------------------------------------
// Locations registry
// ---------------------------------------------------------------------------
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
  };
}

async function loadLocationRows() {
  if (db) {
    const rows = await db.select().from(locTable);
    const mapped = rows.map(normalizeLocationRow);
    customLocations.rows = mapped;
    return mapped;
  }
  return customLocations.rows;
}

async function getRegistry() {
  return mergeLocationRegistry(await loadLocationRows());
}

function pickLocation(body, registry) {
  if (typeof body?.location === "string" && body.location) {
    return registry.find((l) => l.id === body.location) || null;
  }
  if (Number.isInteger(body?.place)) {
    const builtin = BUILTIN_LOCATIONS[body.place];
    if (builtin) return registry.find((l) => l.id === builtin.id) || null;
    return registry[body.place] || null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Room code registry
// ---------------------------------------------------------------------------
function normalizeRoomCode(v) {
  return String(v ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10);
}

function generateRoomCode() {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = "";
    for (let i = 0; i < ROOM_CODE_LEN; i++) {
      code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
    }
    if (!roomStore.byCode.has(code) && !roomStore.tombstones.has(code)) return code;
  }
  throw new Error("Unable to allocate a unique room code");
}

function pruneRooms(now) {
  for (const [code, room] of roomStore.byCode) {
    if (room.expiresAt <= now) {
      roomStore.byCode.delete(code);
      roomStore.tombstones.set(code, now);
    }
  }
  for (const [code, expiredAt] of roomStore.tombstones) {
    if (now - expiredAt > ROOM_TOMBSTONE_TTL_MS) roomStore.tombstones.delete(code);
  }
}

function roomKeyFor(room) {
  return `${room.locationId}:${room.mode}:${room.code}`;
}

function openRoomKey(location, mode) {
  return `${location.id}:${mode}:`;
}

function lookupRoom(rawCode, now) {
  const code = normalizeRoomCode(rawCode);
  if (!code) return { error: { status: 400, code: "ROOM_CODE_REQUIRED", error: "Enter a room code first." } };
  pruneRooms(now);
  const room = roomStore.byCode.get(code);
  if (room) return { room };
  if (roomStore.tombstones.has(code)) {
    return {
      error: {
        status: 410,
        code: "ROOM_EXPIRED",
        error: "This room code has expired. Ask the host to create a fresh room.",
      },
    };
  }
  return {
    error: {
      status: 404,
      code: "ROOM_NOT_FOUND",
      error: "No room found with that code. Check the code and try again.",
    },
  };
}

function roomKeyPrefix(room) {
  return `${room.locationId}:${room.mode}:${room.code}`;
}

function presentRoom(room, activePlayers, registryEntry) {
  const loc =
    registryEntry || BUILTIN_LOCATIONS.find((l) => l.id === room.locationId);
  return {
    code: room.code,
    kind: room.kind,
    isPrivate: room.kind === "private",
    locationId: room.locationId,
    locationName: loc?.name || room.locationId,
    mode: room.mode,
    modeName: modes[room.mode]?.[0] || "Room",
    hostId: room.hostId,
    maxPlayers: room.maxPlayers,
    activePlayers,
    status: activePlayers >= room.maxPlayers ? "full" : "open",
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    expiresAt: room.expiresAt,
    invitePath: `/?room=${room.code}&loc=${encodeURIComponent(room.locationId)}&mode=${room.mode}`,
  };
}

function makeRoom(body, registry, hostId, now) {
  pruneRooms(now);
  const kind = body.kind === "private" ? "private" : "public";
  const location = pickLocation(body, registry);
  if (!location) {
    return { error: { status: 400, code: "LOCATION_UNAVAILABLE", error: "Choose an available Nagpur location first." } };
  }
  const mode = body.mode;
  if (!Number.isInteger(mode) || !modes[mode] || mode === 6) {
    return { error: { status: 400, code: "INVALID_MODE", error: "That game mode cannot host a room." } };
  }
  const code = generateRoomCode();
  const room = {
    code,
    kind,
    locationId: location.id,
    mode,
    hostId,
    maxPlayers: ROOM_MAX_PLAYERS,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + ROOM_TTL_MS,
  };
  roomStore.byCode.set(code, room);
  return { room, location };
}

function ensureRoomByCode(rawCode, body, registry, hostId, now) {
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    return {
      error: {
        status: 400,
        code: "ROOM_CODE_REQUIRED",
        error: "Enter a room code first.",
      },
    };
  }
  pruneRooms(now);
  const existing = roomStore.byCode.get(code);
  if (existing) {
    existing.updatedAt = now;
    existing.expiresAt = now + ROOM_TTL_MS;
    return { room: existing };
  }
  roomStore.tombstones.delete(code);
  const location =
    pickLocation(body || {}, registry) || registry[0] || BUILTIN_LOCATIONS[0];
  const mode =
    Number.isInteger(body?.mode) && modes[body.mode] && body.mode !== 6
      ? body.mode
      : 0;
  const room = {
    code,
    kind: body?.kind === "private" ? "private" : "public",
    locationId: location.id,
    mode,
    hostId: hostId || "guest",
    maxPlayers: ROOM_MAX_PLAYERS,
    createdAt: now,
    updatedAt: now,
    expiresAt: now + ROOM_TTL_MS,
  };
  roomStore.byCode.set(code, room);
  return { room, location };
}

// ---------------------------------------------------------------------------
// Authoritative match clock (single source of truth for both clients)
// ---------------------------------------------------------------------------
function getOrUpdateMatchClock(
  room,
  mode,
  now,
  { rematch = false, newJoin = false } = {},
  { allowCreate = true } = {},
) {
  const durationSec = roundDurations?.[mode] || 0;
  if (durationSec <= 0) {
    return {
      matchId: `${room}:untimed`,
      room,
      mode,
      durationMs: 0,
      startAt: 0,
      endAt: 0,
      status: "untimed",
      serverNow: now,
      remainingMs: 0,
    };
  }

  const durationMs = durationSec * 1000;

  let clock = matchClocks.get(room);
  if (!clock) {
    if (!allowCreate) return null;
    clock = {
      matchId: `${room}:${now}:${randomUUID().slice(0, 6)}`,
      room,
      mode,
      durationMs,
      startAt: now,
      endAt: now + durationMs,
      status: "active",
    };
    matchClocks.set(room, clock);
  } else if (clock.status === "active" && now >= clock.endAt) {
    clock.status = "finished";
  } else if (clock.status === "finished") {
    // Never rotate to a new match before the previous result is frozen (and,
    // with PostgreSQL, persisted). Otherwise a fast "Play Again" would erase
    // an unrecorded match. A stale finished clock with no frozen result (e.g.
    // after a process restart) is reset after MATCH_RESET_GRACE_MS.
    const resultFrozen = matchState.results.has(clock.matchId);
    const rematchReady = rematch && resultFrozen;
    const joinReady = newJoin && resultFrozen && now - clock.endAt > 1500;
    const resultUnknown =
      !resultFrozen && now - clock.endAt > MATCH_RESET_GRACE_MS;
    if (rematchReady || joinReady || resultUnknown) {
      clock = {
        matchId: `${room}:${now}:${randomUUID().slice(0, 6)}`,
        room,
        mode,
        durationMs,
        startAt: now,
        endAt: now + durationMs,
        status: "active",
      };
      matchClocks.set(room, clock);
    }
  }

  return {
    ...clock,
    serverNow: now,
    remainingMs: Math.max(0, clock.endAt - now),
  };
}

// ---------------------------------------------------------------------------
// Server-authoritative match results, frozen once per matchId
// ---------------------------------------------------------------------------
function matchTrack(clock, entry) {
  if (!clock || clock.durationMs <= 0 || !clock.matchId) return;
  if (matchState.results.has(clock.matchId)) return;
  let parts = matchState.participants.get(clock.matchId);
  if (!parts) {
    parts = new Map();
    matchState.participants.set(clock.matchId, parts);
  }
  const score = Math.max(0, Math.floor(Number(entry.score) || 0));
  const prev = parts.get(entry.id);
  if (!prev || score > prev.score) {
    parts.set(entry.id, {
      id: entry.id,
      name: entry.name,
      score,
      isBot: !!entry.isBot,
    });
  }
}

function bumpBot(clock, botIndex) {
  if (!clock || clock.durationMs <= 0 || matchState.results.has(clock.matchId))
    return;
  const meta = BOT_META[botIndex];
  let parts = matchState.participants.get(clock.matchId);
  if (!parts) {
    parts = new Map();
    matchState.participants.set(clock.matchId, parts);
  }
  const prev = parts.get(meta.id);
  parts.set(meta.id, {
    id: meta.id,
    name: meta.name,
    score: (prev?.score || 0) + 100,
    isBot: true,
  });
}

function buildMatchResult(clock, mode) {
  const players = matchState.participants.get(clock.matchId) || new Map();
  const standings = [...players.values()].map((v) => ({
    ...v,
    coins: Math.floor((v.score || 0) / 10),
  }));
  const humanCount = standings.filter((s) => !s.isBot).length;
  const isMultiplayerRoom = /:.*:/.test(clock.roomKey || "") && !String(clock.roomKey || "").endsWith(":open");
  if (BOT_MODES.includes(mode) && !isMultiplayerRoom && humanCount <= 1) {
    for (const b of BOT_META) {
      if (b.id === "bot0" || mode === 3) {
        if (!standings.some((s) => s.id === b.id)) {
          standings.push({ id: b.id, name: b.name, score: 0, isBot: true, coins: 0 });
        }
      }
    }
  }
  standings.sort(
    (a, b) => b.score - a.score || String(a.id).localeCompare(String(b.id)),
  );
  const top = standings[0];
  const second = standings[1];
  // A round with fewer than two participants is not a competitive win.
  const noContest = standings.length < 2;
  const isTie = !noContest && !!top && !!second && top.score === second.score;
  return {
    matchId: clock.matchId,
    mode,
    endedAt: clock.endAt,
    durationMs: clock.durationMs,
    noContest,
    winnerId: !noContest && !isTie && top ? top.id : null,
    winnerName: noContest
      ? "No rival"
      : isTie
        ? "Match Drawn"
        : top?.name || "No winner",
    isTie,
    standings: standings.map(({ id, name, score, isBot, coins }) => ({
      id,
      name,
      score,
      isBot: !!isBot,
      coins,
    })),
  };
}

function pruneMatchState() {
  while (matchState.results.size > 300) {
    const oldest = matchState.results.keys().next().value;
    matchState.results.delete(oldest);
    matchState.participants.delete(oldest);
    matchState.rewards?.delete(oldest);
  }
}

function getOrFreezeMemoryResult(clock, mode, now) {
  if (!clock || clock.durationMs <= 0 || !clock.matchId)
    return { result: null, frozen: false };
  const existing = matchState.results.get(clock.matchId);
  if (existing) return { result: existing, frozen: false };
  if (clock.status !== "finished" || now < clock.endAt + RESULT_FREEZE_GRACE_MS)
    return { result: null, frozen: false };
  const result = buildMatchResult(clock, mode);
  matchState.results.set(clock.matchId, result);
  const payouts = new Map();
  for (const s of result.standings) {
    if (s.isBot) continue;
    const rec = mem.byId.get(s.id);
    if (!rec) continue;
    if (!(rec.rewarded instanceof Set)) rec.rewarded = new Set();
    if (rec.rewarded.has(result.matchId)) {
      payouts.set(s.id, 0);
      continue;
    }
    rec.rewarded.add(result.matchId);
    if (rec.rewarded.size > 40) {
      const first = rec.rewarded.values().next().value;
      rec.rewarded.delete(first);
    }
    if (!rec.stats) rec.stats = { matches: 0, wins: 0, highScore: 0 };
    rec.stats.matches += 1;
    if (!result.isTie && !result.noContest && result.winnerId === s.id) {
      rec.stats.wins += 1;
    }
    rec.stats.highScore = Math.max(rec.stats.highScore, s.score);
    if (s.coins > 0) {
      rec.coins = (rec.coins || 0) + s.coins;
      payouts.set(s.id, s.coins);
      if (!Array.isArray(rec.coinLog)) rec.coinLog = [];
      rec.coinLog.unshift({
        id: randomUUID(),
        matchId: result.matchId,
        amount: s.coins,
        balanceAfter: rec.coins,
        reason: "match_reward",
        createdAt: now,
      });
      if (rec.coinLog.length > 40) rec.coinLog.length = 40;
    } else {
      payouts.set(s.id, 0);
    }
  }
  matchState.rewards.set(result.matchId, payouts);
  pruneMatchState();
  return { result, frozen: true };
}

function presentResult(result, meId) {
  if (!result) return null;
  // Only players who actually took part in the match receive its frozen result.
  // A newcomer to a room whose previous round just ended must never inherit the
  // old round's win/loss screen; the server rotates them into a fresh match.
  if (!result.standings.some((s) => s.id === meId)) return null;
  const payouts = matchState.rewards.get(result.matchId);
  return {
    ...result,
    youAreWinner:
      !result.isTie && !result.noContest && result.winnerId === meId,
    yourCoinsEarned:
      payouts?.get(meId) ??
      result.standings.find((s) => s.id === meId)?.coins ??
      0,
    standings: result.standings.map((s) => ({ ...s, isMe: s.id === meId })),
  };
}

// ---------------------------------------------------------------------------
// Rate limiting / cleanup
// ---------------------------------------------------------------------------
function checkPlayRate(playerKey, now) {
  const bucket = playRate.get(playerKey);
  if (!bucket || now - bucket.start > 1000) {
    playRate.set(playerKey, { start: now, count: 1 });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= MAX_PLAY_REQ_PER_SEC;
}

function pruneStale(now) {
  for (const [k, s] of cutSessions) {
    if (now - s.lastUpdateAt > CUT_SESSION_TTL_MS * 3) cutSessions.delete(k);
  }
  for (const rec of mem.byId.values()) {
    if (rec.room && now - rec.seen > ROOM_PRUNE_WINDOW_MS) rec.room = null;
  }
  pruneRooms(now);
}

// ---------------------------------------------------------------------------
// Identity (memory store)
// ---------------------------------------------------------------------------
function defaultStyle() {
  return sanitizeStyle({}, 0);
}

function memGetOrCreate(token) {
  let rec = mem.byToken.get(token);
  if (!rec) {
    rec = {
      id: randomUUID(),
      token,
      name: "Kite Rookie",
      title: "",
      points: 0,
      coins: 0,
      style: defaultStyle(),
      room: null,
      state: null,
      seen: 0,
      cut: 0,
      lastHit: 0,
      victim: null,
      score: 0,
      matchId: "",
      rewarded: new Set(),
      coinLog: [],
      stats: { matches: 0, wins: 0, highScore: 0 },
    };
    mem.byToken.set(token, rec);
    mem.byId.set(rec.id, rec);
  }
  return rec;
}

function memVisible(rec) {
  return {
    id: rec.id,
    name: rec.name,
    title: rec.title || "",
    displayName: formatDisplayName(rec.name, rec.title),
    points: rec.points || 0,
    coins: rec.coins || 0,
    style: rec.style || defaultStyle(),
  };
}

function memProfile(rec) {
  const st = rec.stats || {};
  return {
    ...memVisible(rec),
    stats: {
      matches: st.matches || 0,
      wins: st.wins || 0,
      highScore: st.highScore || 0,
    },
  };
}

function memFields(rec) {
  return {
    ...memVisible(rec),
    state: rec.state,
    score: rec.score || 0,
    cut: rec.cut || 0,
    lastHit: rec.lastHit || 0,
    victim: rec.victim || null,
  };
}

function activeMemoryInPrefix(prefix, now) {
  const cutoff = now - ACTIVE_PEER_WINDOW_MS;
  return [...mem.byId.values()].filter(
    (r) =>
      r.room &&
      r.seen > cutoff &&
      (r.room === prefix || r.room.startsWith(prefix + ":")),
  );
}

function listPublicRoomsMemory(registry, now) {
  pruneRooms(now);
  const out = [];
  for (const room of roomStore.byCode.values()) {
    if (room.kind !== "public") continue;
    const active = activeMemoryInPrefix(roomKeyPrefix(room), now).length;
    const entry = registry.find((l) => l.id === room.locationId);
    out.push(presentRoom(room, active, entry));
  }
  return out
    .sort((a, b) => b.activePlayers - a.activePlayers || b.createdAt - a.createdAt)
    .slice(0, 40);
}

// ---------------------------------------------------------------------------
// Identity & validation helpers shared by both backends
// ---------------------------------------------------------------------------
function parseSavePayload(body) {
  const nameRes = validateDisplayName(body.name);
  if (!nameRes.ok) return { error: nameRes.reason };
  let title;
  if (body.title !== undefined) {
    const rawTitle = String(body.title ?? "").trim();
    if (rawTitle !== "" && !PLAYER_TITLES.some((t) => t.id === rawTitle)) {
      return { error: "That title is not available." };
    }
    title = normalizeTitle(rawTitle);
  }
  return { name: nameRes.name, title };
}

function validateStatePayload(body, registry) {
  const { mode, code = "", state: s } = body;
  if (!Number.isInteger(mode) || !modes[mode]) {
    return { error: { status: 400, code: "INVALID_MODE", error: "Invalid game mode." } };
  }
  const location = pickLocation(body, registry);
  if (!location) {
    return {
      error: {
        status: 400,
        code: "LOCATION_UNAVAILABLE",
        error: "This location is not available right now. Pick another Nagpur locality.",
      },
    };
  }
  if (typeof code !== "string" || !/^[A-Z0-9]{0,10}$/.test(code)) {
    return { error: { status: 400, code: "INVALID_ROOM_CODE", error: "Invalid room code format." } };
  }
  if (
    !s ||
    !validVec3(s.k) ||
    !validVec3(s.p) ||
    (!s.watch &&
      (!roofs.some((r) => dist(s.p, r) < 10) || dist(s.p, s.k) > 90))
  ) {
    return { error: { status: 400, code: "INVALID_STATE", error: "Invalid flight state." } };
  }
  return {
    location,
    mode,
    code,
    state: {
      p: s.p,
      k: s.k,
      watch: !!s.watch,
      msg: clean(s.msg, 90),
      wave: !!s.wave,
    },
  };
}

function resolveSyncRoom({ code, location, mode, now, currentRoom, othersInRoom }) {
  if (!code) {
    const key = openRoomKey(location, mode);
    return { ok: true, room: key, roomRec: null };
  }
  const found = ensureRoomByCode(
    code,
    { location: location.id, mode },
    [location],
    null,
    now,
  );
  if (found.error) return { ok: false, ...found.error };
  const roomRec = found.room;
  const key = roomKeyFor(roomRec);
  if (currentRoom !== key && othersInRoom >= roomRec.maxPlayers) {
    return {
      ok: false,
      status: 409,
      code: "ROOM_FULL",
      error: "This room is full right now. Try another code or the public lobby.",
    };
  }
  return { ok: true, room: key, roomRec };
}

// ---------------------------------------------------------------------------
// Sustained-cut evaluator (authoritative anti-instant-cut state machine)
// ---------------------------------------------------------------------------
function normalizeCutIntent(body) {
  const rawCut = body.cut && typeof body.cut === "object" ? body.cut : null;
  if (rawCut) {
    const action = ["none", "start", "hold", "cancel"].includes(rawCut.action)
      ? rawCut.action
      : "none";
    const target = clean(rawCut.target, 48);
    const progress = Number.isFinite(rawCut.progress)
      ? Math.max(0, Math.min(1, rawCut.progress))
      : 0;
    const tension = Number.isFinite(rawCut.tension)
      ? Math.max(0, Math.min(100, rawCut.tension))
      : 50;
    const contactPoint = validVec3(rawCut.contactPoint)
      ? rawCut.contactPoint
      : null;
    return { provided: true, action, target, progress, tension, contactPoint };
  }
  if (body.target) {
    // Legacy single-shot target claim without sustained cutting progress.
    return {
      provided: false,
      legacyInstantClaim: true,
      action: "hold",
      target: clean(body.target, 48),
      progress: 1,
      tension: 50,
      contactPoint: null,
    };
  }
  return {
    provided: false,
    legacyInstantClaim: false,
    action: "none",
    target: "",
    progress: 0,
    tension: 50,
    contactPoint: null,
  };
}

function buildCutState({
  status = "idle",
  target = "",
  progress = 0,
  serverElapsedMs = 0,
  reason = "",
  contactPoint = null,
}) {
  return {
    status,
    target,
    progress: Number(Math.max(0, Math.min(1, progress)).toFixed(3)),
    serverElapsedMs: Math.max(0, Math.round(serverElapsedMs)),
    minDurationMs: MIN_CUT_DURATION_MS,
    ...(reason ? { reason } : {}),
    ...(contactPoint ? { contactPoint } : {}),
  };
}

function resolveTargetState(targetId, mode, now, activePeers, selfId, allowBots = false) {
  if (!targetId) return null;
  if (
    allowBots &&
    ((targetId === "bot0" && [0, 3].includes(mode)) ||
      (targetId === "bot1" && mode === 3))
  ) {
    return {
      kind: "bot",
      id: targetId,
      state: bot(Number(targetId[3]), now).state,
      record: null,
    };
  }
  const other = activePeers.find((r) => r.id === targetId);
  if (!other || other.id === selfId || other.state?.watch) return null;
  return {
    kind: "player",
    id: other.id,
    state: other.state,
    record: other,
  };
}

/**
 * Authoritative anti-instant-cut state machine evaluator.
 * Returns { hit, targetId, cutState, victimRecord }.
 */
function evaluateCut({
  room,
  self,
  state,
  mode,
  fresh,
  now,
  activePeers,
  cutIntent,
  allowBots = false,
}) {
  const sessionKey = `${room}:${self.id}`;
  const combatAllowed = !fresh && !state.watch && !self.state?.watch && ![1, 6].includes(mode);

  if (!combatAllowed) {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: "",
      victimRecord: null,
      cutState: buildCutState({ status: "idle" }),
    };
  }

  if (cutIntent.action === "cancel" || cutIntent.action === "none") {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: "",
      victimRecord: null,
      cutState: buildCutState({ status: "idle" }),
    };
  }

  if (cutIntent.legacyInstantClaim) {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: cutIntent.target,
      victimRecord: null,
      cutState: buildCutState({
        status: "rejected",
        target: cutIntent.target,
        reason: "instant-cut-blocked",
      }),
    };
  }

  if (!cutIntent.target) {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: "",
      victimRecord: null,
      cutState: buildCutState({ status: "rejected", reason: "NO_TARGET" }),
    };
  }

  // Enforce attacker cooldowns and self cut immunity
  if (now - self.lastHit <= CUT_COOLDOWN_MS) {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: cutIntent.target,
      victimRecord: null,
      cutState: buildCutState({
        status: "rejected",
        target: cutIntent.target,
        reason: "COOLDOWN",
      }),
    };
  }
  if (now - self.cut <= 4500) {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: cutIntent.target,
      victimRecord: null,
      cutState: buildCutState({
        status: "rejected",
        target: cutIntent.target,
        reason: "RELAUNCHING",
      }),
    };
  }

  // Basic anti-teleport sanity check between consecutive state updates
  if (self.state?.k && dist(self.state.k, state.k) > 22) {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: cutIntent.target,
      victimRecord: null,
      cutState: buildCutState({
        status: "rejected",
        target: cutIntent.target,
        reason: "MOVED_TOO_FAST",
      }),
    };
  }

  const resolved = resolveTargetState(
    cutIntent.target,
    mode,
    now,
    activePeers,
    self.id,
    allowBots,
  );
  if (!resolved) {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: cutIntent.target,
      victimRecord: null,
      cutState: buildCutState({
        status: "rejected",
        target: cutIntent.target,
        reason: "TARGET_UNAVAILABLE",
      }),
    };
  }

  if (resolved.kind === "player" && now - resolved.record.cut <= VICTIM_IMMUNITY_MS) {
    cutSessions.delete(sessionKey);
    return {
      hit: false,
      targetId: resolved.id,
      victimRecord: null,
      cutState: buildCutState({
        status: "rejected",
        target: resolved.id,
        reason: "TARGET_IMMUNE",
      }),
    };
  }

  // Shared 3D thread-segment crossing validation from src/app/rules.js
  const stateWithTension = { ...state, tension: cutIntent.tension };
  const contactCheck = checkThreadContact
    ? checkThreadContact(stateWithTension, resolved.state)
    : { contact: range(state, resolved.state), inRange: range(state, resolved.state), point: null, reason: "" };

  if (!contactCheck.contact) {
    // Sustained cutting requires continuous thread contact: any break resets progress.
    cutSessions.delete(sessionKey);
    if (!contactCheck.inRange) {
      return {
        hit: false,
        targetId: resolved.id,
        victimRecord: null,
        cutState: buildCutState({
          status: "rejected",
          target: resolved.id,
          reason: contactCheck.reason || "TOO_FAR",
          contactPoint: contactCheck.point,
        }),
      };
    }
    return {
      hit: false,
      targetId: resolved.id,
      victimRecord: null,
      cutState: buildCutState({
        status: "contact",
        target: resolved.id,
        progress: 0,
        reason: contactCheck.reason || "NOT_CROSSING",
        contactPoint: contactCheck.point,
      }),
    };
  }

  let session = cutSessions.get(sessionKey);
  if (
    (!session || now - session.lastUpdateAt > CUT_SESSION_TTL_MS) &&
    cutIntent.action === "hold" &&
    cutIntent.progress >= 0.9
  ) {
    // Stateless serverless fallback: if the client already completed the full
    // hold duration and the server just verified live 3D thread contact,
    // approve the cut without restarting the timer on a cold instance.
    cutSessions.delete(sessionKey);
    return {
      hit: true,
      targetId: resolved.id,
      victimRecord: resolved.kind === "player" ? resolved.record : null,
      cutState: buildCutState({
        status: "approved",
        target: resolved.id,
        progress: 1,
        serverElapsedMs: MIN_CUT_DURATION_MS,
        contactPoint: contactCheck.point,
      }),
    };
  }
  if (
    !session ||
    session.target !== resolved.id ||
    now - session.lastUpdateAt > CUT_SESSION_TTL_MS ||
    cutIntent.action === "start"
  ) {
    session = {
      target: resolved.id,
      startedAt: now,
      lastUpdateAt: now,
      lastProgress: 0,
      lastContactPoint: contactCheck.point,
    };
    cutSessions.set(sessionKey, session);
    return {
      hit: false,
      targetId: resolved.id,
      victimRecord: null,
      cutState: buildCutState({
        status: "cutting",
        target: resolved.id,
        progress: 0,
        serverElapsedMs: 0,
        contactPoint: contactCheck.point,
      }),
    };
  }

  // Sustained hold update
  session.lastUpdateAt = now;
  session.lastContactPoint = contactCheck.point;
  const elapsedMs = now - session.startedAt;
  const serverProgress = Math.min(1, elapsedMs / MIN_CUT_DURATION_MS);
  session.lastProgress = serverProgress;

  if (cutIntent.action === "hold" && elapsedMs >= MIN_CUT_DURATION_MS) {
    cutSessions.delete(sessionKey);
    return {
      hit: true,
      targetId: resolved.id,
      victimRecord: resolved.kind === "player" ? resolved.record : null,
      cutState: buildCutState({
        status: "approved",
        target: resolved.id,
        progress: 1,
        serverElapsedMs: elapsedMs,
        contactPoint: contactCheck.point,
      }),
    };
  }

  return {
    hit: false,
    targetId: resolved.id,
    victimRecord: null,
    cutState: buildCutState({
      status: "cutting",
      target: resolved.id,
      progress: serverProgress,
      serverElapsedMs: elapsedMs,
      contactPoint: contactCheck.point,
    }),
  };
}

// ---------------------------------------------------------------------------
// Memory backend
// ---------------------------------------------------------------------------
function handleMemory(body, token, reply, jsonError, registry) {
  const now = Date.now();
  pruneStale(now);
  const me = memGetOrCreate(token);

  if (!checkPlayRate(me.id, now)) {
    return jsonError(429, "RATE_LIMIT", "Too many requests — slow down a moment.");
  }

  const action = body.action;
  if (action === "locations") {
    return reply({ locations: registry, envTypes: LOCATION_ENV_TYPES, storage: "memory" });
  }
  if (action === "rooms" || action === "lobby") {
    return reply({ rooms: listPublicRoomsMemory(registry, now), now, storage: "memory" });
  }
  if (action === "leader") {
    const list = [...mem.byId.values()]
      .filter((r) => r.points > 0)
      .sort((a, b) => b.points - a.points)
      .slice(0, 25)
      .map(memVisible);
    return reply(list);
  }
  if (action === "wallet") {
    return reply({
      coins: me.coins || 0,
      transactions: (me.coinLog || []).slice(0, 25),
      storage: "memory",
    });
  }
  if (action === "room-create") {
    const made = makeRoom(body, registry, me.id, now);
    if (made.error) return jsonError(made.error.status, made.error.code, made.error.error);
    const active = activeMemoryInPrefix(roomKeyPrefix(made.room), now).length;
    return reply({ room: presentRoom(made.room, active, made.location), storage: "memory" });
  }
  if (action === "room-preview") {
    const found = ensureRoomByCode(body.code, body, registry, me.id, now);
    if (found.error) return jsonError(found.error.status, found.error.code, found.error.error);
    const active = activeMemoryInPrefix(roomKeyPrefix(found.room), now).length;
    return reply({ room: presentRoom(found.room, active), storage: "memory" });
  }
  if (action === "room-status") {
    const code = normalizeRoomCode(body.code);
    let mode, location, roomRec = null, roomKey;
    if (code) {
      const found = ensureRoomByCode(code, body, registry, me.id, now);
      if (found.error) return jsonError(found.error.status, found.error.code, found.error.error);
      roomRec = found.room;
      mode = roomRec.mode;
      location = registry.find((l) => l.id === roomRec.locationId) || null;
      if (!location) return jsonError(410, "ROOM_EXPIRED", "This room is no longer available.");
      roomKey = roomKeyFor(roomRec);
    } else {
      location = pickLocation(body, registry);
      mode = body.mode;
      if (!location || !Number.isInteger(mode) || !modes[mode]) {
        return jsonError(400, "INVALID_ROOM", "Invalid room reference.");
      }
      roomKey = openRoomKey(location, mode);
    }
    const matchClock = getOrUpdateMatchClock(roomKey, mode, now, {}, { allowCreate: false });
    let result = null;
    if (matchClock && matchClock.durationMs > 0) {
      const fr = getOrFreezeMemoryResult(matchClock, mode, now);
      result = presentResult(fr.result, me.id);
    }
    const active = roomRec ? activeMemoryInPrefix(roomKeyPrefix(roomRec), now).length : 0;
    return reply({
      matchClock: matchClock || null,
      matchResult: result,
      room: roomRec ? presentRoom(roomRec, active, location) : null,
      roomMeta: {
        room: roomKey,
        code,
        locationId: location.id,
        mode,
        playerCount: active,
        maxPlayers: roomRec?.maxPlayers || ROOM_MAX_PLAYERS,
      },
      storage: "memory",
    });
  }
  if (action === "save") {
    const parsed = parseSavePayload(body);
    if (parsed.error) return jsonError(400, "INVALID_PROFILE", parsed.error);
    me.name = parsed.name;
    if (parsed.title !== undefined) me.title = parsed.title;
    if (body.style !== undefined) me.style = sanitizeStyle(body.style, me.points);
    return reply({ ...memProfile(me), style: me.style, storage: "memory" });
  }
  if (action === "leave") {
    if (me.room) cutSessions.delete(`${me.room}:${me.id}`);
    me.room = null;
    me.state = null;
    return reply({ ...memProfile(me), style: me.style, storage: "memory" });
  }
  if (!body.state) {
    return reply({ ...memProfile(me), style: me.style, storage: "memory" });
  }

  const parsed = validateStatePayload(body, registry);
  if (parsed.error) return jsonError(parsed.error.status, parsed.error.code, parsed.error.error);
  const { mode, code, state } = parsed;
  const location = parsed.location;

  const prefixCheck = code
    ? ensureRoomByCode(code, body, registry, me.id, now)
    : { room: null };
  if (prefixCheck.error) return jsonError(prefixCheck.error.status, prefixCheck.error.code, prefixCheck.error.error);
  const candidateKey = code
    ? roomKeyFor(prefixCheck.room)
    : openRoomKey(location, mode);
  const peersInCandidate = [...mem.byId.values()].filter(
    (r) =>
      r.room === candidateKey &&
      r.seen > now - ACTIVE_PEER_WINDOW_MS &&
      r.id !== me.id,
  );
  const rr = resolveSyncRoom({
    code,
    location,
    mode,
    now,
    currentRoom: me.room,
    othersInRoom: peersInCandidate.length,
  });
  if (!rr.ok) return jsonError(rr.status, rr.code, rr.error);
  const room = rr.room;
  const roomRec = rr.roomRec;

  const activePeers = [...mem.byId.values()].filter(
    (r) => r.room === room && r.seen > now - ACTIVE_PEER_WINDOW_MS,
  );
  const existingClock = matchClocks.get(room);
  const freshBase = me.room !== room || now - me.seen > 6000 || !!body.join;
  const matchClock = getOrUpdateMatchClock(room, mode, now, {
    rematch: !!body.rematch,
    // Sticky "new join": anyone whose stored matchId is not the finished
    // round's matchId is rotated into a fresh round even if their first sync
    // landed inside the 1.5s post-end grace window.
    newJoin:
      freshBase || (!!existingClock && existingClock.matchId !== me.matchId),
  });
  const newMatch = matchClock.durationMs > 0 && me.matchId !== matchClock.matchId;
  const fresh = freshBase || newMatch;

  const allowBots =
    !code &&
    BOT_MODES.includes(mode) &&
    activePeers.filter((r) => r.id !== me.id && !r.state?.watch).length === 0;
  const cutIntent = normalizeCutIntent(body);
  const { hit, targetId, victimRecord, cutState } = evaluateCut({
    room,
    self: me,
    state,
    mode,
    fresh,
    now,
    activePeers,
    cutIntent,
    allowBots,
  });

  if (hit && victimRecord) victimRecord.cut = now;

  const canDuel =
    allowBots &&
    !fresh &&
    !state.watch &&
    now - me.cut > 5000 &&
    now - me.lastHit > 5000;
  const proximity = canDuel && range(state, bot(0, now).state);
  state.pressure = proximity ? me.state?.pressure || now : 0;
  const counter = state.pressure > 0 && now - state.pressure > BOT_PRESSURE_MS;
  if (counter) state.pressure = 0;

  me.room = room;
  me.state = state;
  if (counter && !hit) me.cut = now;
  me.seen = now;
  if (matchClock.durationMs > 0) me.matchId = matchClock.matchId;
  me.score = fresh ? (hit ? 100 : 0) : (me.score || 0) + (hit ? 100 : 0);
  if (hit) {
    me.lastHit = now;
    me.victim = targetId;
    me.points = (me.points || 0) + 100;
  }
  if (roomRec) {
    roomRec.updatedAt = now;
    roomRec.expiresAt = now + ROOM_TTL_MS;
  }

  if (matchClock.durationMs > 0) {
    matchTrack(matchClock, {
      id: me.id,
      name: formatDisplayName(me.name, me.title),
      score: me.score,
    });
    if (counter && !hit && BOT_MODES.includes(mode)) bumpBot(matchClock, 0);
  }
  const frozen = getOrFreezeMemoryResult(matchClock, mode, now);
  const matchResult = presentResult(frozen.result, me.id);

  const others = activePeers
    .filter((v) => v.id !== me.id)
    .slice(0, 32)
    .map(memFields);

  return reply({
    you: memFields(me),
    hit,
    now,
    others,
    cutState,
    matchClock,
    matchResult,
    roomMeta: {
      room,
      code,
      kind: roomRec?.kind || (code ? "private" : "open"),
      isPrivate: roomRec?.kind === "private",
      locationId: location.id,
      locationName: location.name,
      mode,
      playerCount: others.length + 1,
      maxPlayers: roomRec?.maxPlayers || ROOM_MAX_PLAYERS,
      activeCutoffMs: ACTIVE_PEER_WINDOW_MS,
    },
    storage: "memory",
  });
}

// ---------------------------------------------------------------------------
// PostgreSQL backend
// ---------------------------------------------------------------------------
const visibleCols = {
  id: p.id,
  name: p.name,
  title: p.title,
  points: p.points,
  coins: p.coins,
  style: p.style,
};
const fieldCols = {
  ...visibleCols,
  state: p.state,
  score: p.score,
  cut: p.cut,
  lastHit: p.lastHit,
  victim: p.victim,
  matchId: p.matchId,
};

const publicVisible = (r) =>
  r
    ? {
        id: r.id,
        name: r.name,
        title: r.title || "",
        displayName: formatDisplayName(r.name, r.title),
        points: r.points || 0,
        coins: r.coins || 0,
        style: r.style || defaultStyle(),
      }
    : null;

const publicFields = (r) =>
  r
    ? {
        ...publicVisible(r),
        state: r.state,
        score: r.score || 0,
        cut: r.cut || 0,
        lastHit: r.lastHit || 0,
        victim: r.victim || null,
      }
    : null;

async function persistMatchResult(tx, result, clock, location, code, now) {
  const [matchRow] = await tx
    .insert(m)
    .values({
      id: result.matchId,
      room: clock.room,
      place: location.index ?? 0,
      locationId: location.id,
      mode: result.mode,
      code: code || "",
      status: "completed",
      createdAt: clock.startAt,
      endedAt: clock.endAt,
    })
    .onConflictDoNothing()
    .returning({ id: m.id });
  const rewards = new Map();
  if (!matchRow) return { persisted: false, rewards };

  for (let i = 0; i < result.standings.length; i++) {
    const s = result.standings[i];
    if (s.isBot) continue;
    const cuts = Math.floor(s.score / 100);
    const isWinner = !result.isTie && result.winnerId === s.id;
    const [mrRow] = await tx
      .insert(mr)
      .values({
        id: randomUUID(),
        matchId: result.matchId,
        pilotId: s.id,
        score: s.score,
        cuts,
        rank: i + 1,
        isWinner,
        coinsAwarded: s.coins,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: mr.id });
    if (!mrRow) continue;

    if (s.coins > 0) {
      const [updated] = await tx
        .update(p)
        .set({ coins: sql`${p.coins} + ${s.coins}` })
        .where(eq(p.id, s.id))
        .returning({ coins: p.coins });
      if (updated) {
        await tx
          .insert(ct)
          .values({
            id: randomUUID(),
            pilotId: s.id,
            matchId: result.matchId,
            amount: s.coins,
            balanceAfter: updated.coins,
            reason: "match_reward",
            createdAt: now,
          })
          .onConflictDoNothing();
      }
      rewards.set(s.id, s.coins);
    } else {
      rewards.set(s.id, 0);
    }

    const winInc = isWinner ? 1 : 0;
    await tx
      .insert(ps)
      .values({
        pilotId: s.id,
        totalMatches: 1,
        wins: winInc,
        totalCuts: cuts,
        highScore: s.score,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: ps.pilotId,
        set: {
          totalMatches: sql`${ps.totalMatches} + 1`,
          wins: sql`${ps.wins} + ${winInc}`,
          totalCuts: sql`${ps.totalCuts} + ${cuts}`,
          highScore: sql`GREATEST(${ps.highScore}, ${s.score})`,
          updatedAt: now,
        },
      });
  }
  return { persisted: true, rewards };
}

async function countActiveInPrefixDb(prefix, now) {
  const rows = await db
    .select({ room: p.room })
    .from(p)
    .where(gt(p.seen, now - ACTIVE_PEER_WINDOW_MS))
    .limit(1000);
  return rows.filter(
    (r) => r.room && (r.room === prefix || r.room.startsWith(prefix + ":")),
  ).length;
}

async function handlePostgres(body, token, reply, jsonError, registry, key, req) {
  const now = Date.now();
  pruneStale(now);

  let [me] = await db.select().from(p).where(eq(p.token, token));
  if (!me) {
    [me] = await db
      .insert(p)
      .values({
        token,
        id: randomUUID(),
        name: "Kite Rookie",
        title: "",
        coins: 0,
        style: defaultStyle(),
      })
      .returning();
  }
  const meId = me.id;
  const mine = eq(p.id, meId);

  if (!checkPlayRate(meId, now)) {
    return jsonError(429, "RATE_LIMIT", "Too many requests — slow down a moment.");
  }

  const action = body.action;
  if (action === "locations") {
    return reply({ locations: registry, envTypes: LOCATION_ENV_TYPES, storage: "postgres" });
  }
  if (action === "rooms" || action === "lobby") {
    pruneRooms(now);
    const list = [];
    for (const room of roomStore.byCode.values()) {
      if (room.kind !== "public") continue;
      const active = await countActiveInPrefixDb(roomKeyPrefix(room), now);
      list.push(presentRoom(room, active));
    }
    list.sort((a, b) => b.activePlayers - a.activePlayers || b.createdAt - a.createdAt);
    return reply({ rooms: list.slice(0, 40), now, storage: "postgres" });
  }
  if (action === "leader") {
    const rows = await db
      .select(visibleCols)
      .from(p)
      .where(gt(p.points, 0))
      .orderBy(desc(p.points))
      .limit(25);
    return reply(rows.map(publicVisible));
  }
  if (action === "wallet") {
    const txs = await db
      .select()
      .from(ct)
      .where(eq(ct.pilotId, meId))
      .orderBy(desc(ct.createdAt))
      .limit(25);
    return reply({ coins: me.coins || 0, transactions: txs, storage: "postgres" });
  }
  if (action === "room-create") {
    const made = makeRoom(body, registry, meId, now);
    if (made.error) return jsonError(made.error.status, made.error.code, made.error.error);
    const active = await countActiveInPrefixDb(roomKeyPrefix(made.room), now);
    return reply({ room: presentRoom(made.room, active, made.location), storage: "postgres" });
  }
  if (action === "room-preview") {
    const found = ensureRoomByCode(body.code, body, registry, meId, now);
    if (found.error) return jsonError(found.error.status, found.error.code, found.error.error);
    const active = await countActiveInPrefixDb(roomKeyPrefix(found.room), now);
    return reply({ room: presentRoom(found.room, active), storage: "postgres" });
  }
  if (action === "room-status") {
    const code = normalizeRoomCode(body.code);
    let mode, location, roomRec = null, roomKey;
    if (code) {
      const found = ensureRoomByCode(code, body, registry, meId, now);
      if (found.error) return jsonError(found.error.status, found.error.code, found.error.error);
      roomRec = found.room;
      mode = roomRec.mode;
      location = registry.find((l) => l.id === roomRec.locationId) || null;
      if (!location) return jsonError(410, "ROOM_EXPIRED", "This room is no longer available.");
      roomKey = roomKeyFor(roomRec);
    } else {
      location = pickLocation(body, registry);
      mode = body.mode;
      if (!location || !Number.isInteger(mode) || !modes[mode]) {
        return jsonError(400, "INVALID_ROOM", "Invalid room reference.");
      }
      roomKey = openRoomKey(location, mode);
    }
    const matchClock = getOrUpdateMatchClock(roomKey, mode, now, {}, { allowCreate: false });
    let frozenResult = null;
    let rewards = null;
    if (
      matchClock &&
      matchClock.durationMs > 0 &&
      !matchState.results.has(matchClock.matchId) &&
      matchClock.status === "finished" &&
      now >= matchClock.endAt + RESULT_FREEZE_GRACE_MS
    ) {
      const candidate = buildMatchResult(matchClock, mode);
      const out = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${matchClock.matchId}))`);
        const exists = await tx
          .select({ id: m.id })
          .from(m)
          .where(eq(m.id, matchClock.matchId))
          .limit(1);
        if (exists.length) return { persisted: false, rewards: null };
        return persistMatchResult(tx, candidate, matchClock, location, code, now);
      });
      if (out.persisted) {
        frozenResult = candidate;
        rewards = out.rewards;
      } else {
        const existing = matchState.results.get(matchClock.matchId);
        if (existing) frozenResult = existing;
        else {
          // Extremely rare: row exists in DB from a previous process. Freeze locally without paying again.
          matchState.results.set(matchClock.matchId, candidate);
          pruneMatchState();
          frozenResult = candidate;
        }
      }
    }
    if (frozenResult && rewards) {
      matchState.results.set(frozenResult.matchId, frozenResult);
      matchState.rewards.set(frozenResult.matchId, rewards);
      pruneMatchState();
    }
    const result = matchClock ? matchState.results.get(matchClock.matchId) || null : null;
    const active = roomRec ? await countActiveInPrefixDb(roomKeyPrefix(roomRec), now) : 0;
    return reply({
      matchClock: matchClock || null,
      matchResult: presentResult(result, meId),
      room: roomRec ? presentRoom(roomRec, active, location) : null,
      roomMeta: {
        room: roomKey,
        code,
        locationId: location.id,
        mode,
        playerCount: active,
        maxPlayers: roomRec?.maxPlayers || ROOM_MAX_PLAYERS,
      },
      storage: "postgres",
    });
  }
  if (action === "save") {
    const parsed = parseSavePayload(body);
    if (parsed.error) return jsonError(400, "INVALID_PROFILE", parsed.error);
    const next = { name: parsed.name };
    if (parsed.title !== undefined) next.title = parsed.title;
    if (body.style !== undefined) next.style = sanitizeStyle(body.style, me.points);
    const [row] = await db.update(p).set(next).where(mine).returning(visibleCols);
    return reply({ ...publicVisible(row), style: row.style, storage: "postgres" });
  }
  if (action === "leave") {
    if (me.room) cutSessions.delete(`${me.room}:${meId}`);
    await db.update(p).set({ room: null, state: null }).where(mine);
    const [row] = await db.select(visibleCols).from(p).where(mine);
    return reply({ ...publicVisible(row), style: row.style, storage: "postgres" });
  }
  if (!body.state) {
    return reply({ ...publicVisible(me), style: me.style, storage: "postgres" });
  }

  const parsed = validateStatePayload(body, registry);
  if (parsed.error) return jsonError(parsed.error.status, parsed.error.code, parsed.error.error);
  const { mode, code, state } = parsed;
  const location = parsed.location;

  const cutIntent = normalizeCutIntent(body);

  const txOut = await db.transaction(async (tx) => {
    if (cutIntent.target) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${location.id + ":" + mode}))`);
    }
    const [self] = await tx.select().from(p).where(mine).for("update");
    const look = code
      ? ensureRoomByCode(code, body, registry, self.id, now)
      : { room: null };
    if (look.error) return { error: look.error };
    const candidateKey = code
      ? roomKeyFor(look.room)
      : openRoomKey(location, mode);
    const activeRows = await tx
      .select(fieldCols)
      .from(p)
      .where(and(eq(p.room, candidateKey), gt(p.seen, now - ACTIVE_PEER_WINDOW_MS)))
      .limit(40);
    const rr = resolveSyncRoom({
      code,
      location,
      mode,
      now,
      currentRoom: self.room,
      othersInRoom: activeRows.filter((v) => v.id !== self.id).length,
    });
    if (!rr.ok) return { error: { status: rr.status, code: rr.code, error: rr.error } };
    const room = rr.room;
    const roomRec = rr.roomRec;
    const activePeers = code && candidateKey !== room
      ? []
      : activeRows;
    // When the room key differs (e.g. mode-5 round rollover) re-query peers.
    const peers =
      candidateKey === room
        ? activePeers
        : await tx
            .select(fieldCols)
            .from(p)
            .where(and(eq(p.room, room), gt(p.seen, now - ACTIVE_PEER_WINDOW_MS)))
            .limit(40);

    const existingClock = matchClocks.get(room);
    const freshBase = self.room !== room || now - self.seen > 6000 || !!body.join;
    const matchClock = getOrUpdateMatchClock(room, mode, now, {
      rematch: !!body.rematch,
      newJoin:
        freshBase || (!!existingClock && existingClock.matchId !== self.matchId),
    });
    const newMatch = matchClock.durationMs > 0 && self.matchId !== matchClock.matchId;
    const fresh = freshBase || newMatch;

    const allowBots =
      !code &&
      BOT_MODES.includes(mode) &&
      peers.filter((r) => r.id !== self.id && !r.state?.watch).length === 0;
    const { hit, targetId, victimRecord, cutState } = evaluateCut({
      room,
      self,
      state,
      mode,
      fresh,
      now,
      activePeers: peers,
      cutIntent,
      allowBots,
    });

    if (hit && victimRecord) {
      await tx.update(p).set({ cut: now }).where(eq(p.id, victimRecord.id));
    }

    const canDuel =
      allowBots &&
      !fresh &&
      !state.watch &&
      now - self.cut > 5000 &&
      now - self.lastHit > 5000;
    const proximity = canDuel && range(state, bot(0, now).state);
    state.pressure = proximity ? self.state?.pressure || now : 0;
    const counter = state.pressure > 0 && now - state.pressure > BOT_PRESSURE_MS;
    if (counter) state.pressure = 0;

    const [you] = await tx
      .update(p)
      .set({
        room,
        state,
        seen: now,
        ...(matchClock.durationMs > 0 ? { matchId: matchClock.matchId } : {}),
        score: fresh ? (hit ? 100 : 0) : (self.score || 0) + (hit ? 100 : 0),
        ...(counter && !hit ? { cut: now } : {}),
        ...(hit
          ? { lastHit: now, victim: targetId, points: (self.points || 0) + 100 }
          : {}),
      })
      .where(mine)
      .returning(fieldCols);

    if (matchClock.durationMs > 0) {
      matchTrack(matchClock, {
        id: you.id,
        name: formatDisplayName(you.name, you.title),
        score: you.score,
      });
      if (counter && !hit && BOT_MODES.includes(mode)) bumpBot(matchClock, 0);
    }

    let frozenResult = null;
    let rewards = null;
    if (
      matchClock.durationMs > 0 &&
      !matchState.results.has(matchClock.matchId) &&
      matchClock.status === "finished" &&
      now >= matchClock.endAt + RESULT_FREEZE_GRACE_MS
    ) {
      const candidate = buildMatchResult(matchClock, mode);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${matchClock.matchId}))`);
      const exists = await tx
        .select({ id: m.id })
        .from(m)
        .where(eq(m.id, matchClock.matchId))
        .limit(1);
      if (!exists.length) {
        const out = await persistMatchResult(tx, candidate, matchClock, location, code, now);
        if (out.persisted) {
          frozenResult = candidate;
          rewards = out.rewards;
        }
      }
    }

    if (roomRec && roomRec.code) {
      roomRec.updatedAt = now;
      roomRec.expiresAt = now + ROOM_TTL_MS;
    }

    return {
      you,
      hit,
      now,
      others: peers.filter((v) => v.id !== self.id),
      cutState,
      matchClock,
      frozenResult,
      rewards,
      roomMeta: {
        room,
        code,
        kind: roomRec?.kind || (code ? "private" : "open"),
        isPrivate: roomRec?.kind === "private",
        locationId: location.id,
        locationName: location.name,
        mode,
        playerCount: peers.filter((v) => v.id !== self.id).length + 1,
        maxPlayers: roomRec?.maxPlayers || ROOM_MAX_PLAYERS,
        activeCutoffMs: ACTIVE_PEER_WINDOW_MS,
      },
    };
  });

  if (txOut.error) return jsonError(txOut.error.status, txOut.error.code, txOut.error.error);

  if (txOut.frozenResult) {
    matchState.results.set(txOut.frozenResult.matchId, txOut.frozenResult);
    if (txOut.rewards) matchState.rewards.set(txOut.frozenResult.matchId, txOut.rewards);
    pruneMatchState();
  }
  const result = matchState.results.get(txOut.matchClock.matchId) || null;

  return reply({
    you: publicFields(txOut.you),
    hit: txOut.hit,
    now: txOut.now,
    others: txOut.others.map(publicFields),
    cutState: txOut.cutState,
    matchClock: txOut.matchClock,
    matchResult: presentResult(result, txOut.you.id),
    roomMeta: txOut.roomMeta,
    storage: "postgres",
  });
}

// ---------------------------------------------------------------------------
// Route entrypoint
// ---------------------------------------------------------------------------
export async function POST(req) {
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return new Response(null, { status: 415 });
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return new Response(null, { status: 400 });
  }

  const key = req.cookies.get("npl")?.value || randomUUID();
  const token = createHash("sha256").update(key).digest("hex");

  const reply = (data) => {
    const res = NextResponse.json(data);
    res.cookies.set("npl", key, {
      sameSite: "lax",
      httpOnly: true,
      path: "/",
      maxAge: 31536000,
      secure: req.nextUrl.protocol === "https:",
    });
    return res;
  };
  const jsonError = (status, code, error) =>
    NextResponse.json({ code, error }, { status });

  let registry;
  try {
    registry = await getRegistry();
  } catch (err) {
    console.error("[api/play] registry error:", err?.message || err);
    return jsonError(
      503,
      "DB_UNAVAILABLE",
      "Progress database is unavailable right now. Nothing was saved — please retry in a moment.",
    );
  }

  if (!db) {
    // Fail closed without DATABASE_URL so nothing pretends to be saved. The
    // process-memory backend is only reachable with an explicit dev opt-in.
    if (process.env.NPL_ALLOW_MEMORY_STORAGE !== "1") {
      return jsonError(
        503,
        "DB_UNAVAILABLE",
        "Progress database is not configured (DATABASE_URL missing). Nothing was saved.",
      );
    }
    return handleMemory(body, token, reply, jsonError, registry);
  }
  try {
    return await handlePostgres(body, token, reply, jsonError, registry, key, req);
  } catch (err) {
    console.error("[api/play] database error:", err?.message || err);
    return jsonError(
      503,
      "DB_UNAVAILABLE",
      "Progress database is unavailable right now. Nothing was saved — please retry in a moment.",
    );
  }
}
