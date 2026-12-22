import {
  pgTable,
  text,
  integer,
  jsonb,
  bigint,
  boolean,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// Preserved legacy/guest pilot table for seamless compatibility with existing
// cookie-based play sessions and leaderboards.
export const pilots = pgTable(
  "pilots",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    name: text().notNull(),
    title: text().default("").notNull(),
    points: integer().default(0).notNull(),
    coins: integer().default(0).notNull(),
    style: jsonb(),
    room: text(),
    state: jsonb(),
    seen: bigint({ mode: "number" }).default(0).notNull(),
    cut: bigint({ mode: "number" }).default(0).notNull(),
    lastHit: bigint({ mode: "number" }).default(0).notNull(),
    victim: text(),
    score: integer().default(0).notNull(),
    matchId: text("match_id").default("").notNull(),
  },
  (t) => [index("active_room").on(t.room, t.seen)],
);

// Append-only coin ledger. The unique (pilot_id, match_id, reason) constraint
// makes match rewards idempotent: a reward can never be paid out twice.
export const coinTransactions = pgTable(
  "coin_transactions",
  {
    id: text().primaryKey(),
    pilotId: text("pilot_id")
      .notNull()
      .references(() => pilots.id, { onDelete: "cascade" }),
    matchId: text("match_id"),
    amount: integer().notNull(),
    balanceAfter: integer("balance_after").default(0).notNull(),
    reason: text().notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [
    uniqueIndex("coin_tx_pilot_match_reason_idx").on(t.pilotId, t.matchId, t.reason),
    index("coin_tx_pilot_idx").on(t.pilotId, t.createdAt),
  ],
);

// Scalable location registry: built-in localities live in code, extra
// locations added through the management API are stored here.
export const locations = pgTable(
  "locations",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    lat: text().notNull(),
    lng: text().notNull(),
    envType: text("env_type").notNull(),
    landmark: text().notNull().default("neighbourhood"),
    landmarkLabel: text("landmark_label").notNull().default(""),
    metro: text().notNull().default(""),
    zone: text().notNull().default("Nagpur"),
    seed: integer().notNull().default(0),
    playable: boolean().notNull().default(true),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [index("locations_env_idx").on(t.envType)],
);

// Registered player accounts (salted scrypt password hash only; never plaintext).
export const users = pgTable(
  "users",
  {
    id: text().primaryKey(),
    username: text().notNull().unique(),
    email: text().unique(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    avatarStyle: jsonb("avatar_style"),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [uniqueIndex("users_username_idx").on(t.username)],
);

// Server-side hashed session tokens (raw tokens live only in HttpOnly cookies).
export const sessions = pgTable(
  "sessions",
  {
    id: text().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    lastSeenAt: bigint("last_seen_at", { mode: "number" }).notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    userAgent: text("user_agent"),
  },
  (t) => [
    index("sessions_user_idx").on(t.userId),
    index("sessions_expires_idx").on(t.expiresAt),
  ],
);

// Match lifecycle records for rooms, tournaments, and future replay/analytics.
export const matches = pgTable(
  "matches",
  {
    id: text().primaryKey(),
    room: text().notNull(),
    place: integer().notNull(),
    locationId: text("location_id").default("manewada-chowk").notNull(),
    mode: integer().notNull(),
    code: text().default("").notNull(),
    status: text().default("active").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    endedAt: bigint("ended_at", { mode: "number" }),
  },
  (t) => [
    index("matches_room_idx").on(t.room),
    index("matches_status_idx").on(t.status),
  ],
);

// Per-player result within a completed or active match.
export const matchResults = pgTable(
  "match_results",
  {
    id: text().primaryKey(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    pilotId: text("pilot_id").notNull(),
    userId: text("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    score: integer().default(0).notNull(),
    cuts: integer().default(0).notNull(),
    timesCut: integer("times_cut").default(0).notNull(),
    rank: integer().default(0).notNull(),
    isWinner: boolean("is_winner").default(false).notNull(),
    coinsAwarded: integer("coins_awarded").default(0).notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [
    uniqueIndex("match_results_match_pilot_idx").on(t.matchId, t.pilotId),
    index("match_results_user_idx").on(t.userId),
  ],
);

// Aggregate career statistics for registered and guest pilots.
export const playerStats = pgTable(
  "player_stats",
  {
    pilotId: text("pilot_id").primaryKey(),
    userId: text("user_id")
      .unique()
      .references(() => users.id, { onDelete: "set null" }),
    totalMatches: integer("total_matches").default(0).notNull(),
    wins: integer().default(0).notNull(),
    totalCuts: integer("total_cuts").default(0).notNull(),
    totalTimesCut: integer("total_times_cut").default(0).notNull(),
    highScore: integer("high_score").default(0).notNull(),
    bestStreak: integer("best_streak").default(0).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (t) => [index("player_stats_high_score_idx").on(t.highScore)],
);
