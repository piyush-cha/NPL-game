# Nagpur Patang League — Architecture

Last updated: 2026-12-22 (reflecting the verified code in this working tree).

## High-Level Overview

```
Browser (Next.js 16.4.6 App Router + React 19.2.6 + Three.js 0.180)
  ├── src/app/page.jsx        Landing page, menu panels 0-8, account UI, guest profile,
  │                           localStorage prefs, next/image avatar, rAF boot for URL/prefs
  ├── src/app/session.jsx     In-flight HUD, keyboard + touch controls (WALK/STEER sticks,
  │                           hold CUT button), camera switch, cut status widget, pause, exit
  ├── src/app/engine.js       Game loop, input dispatch, per-frame combat stepping,
  │                           server sync (240 ms idle / 140 ms while CUTTING), bot-pressure
  │                           warning, cinematic triggers, audio events, __NPL_DEBUG__ snapshot
  ├── src/app/physics.js      Fixed-timestep kite/character physics, wind, roof bounds, tether
  ├── src/app/combat.js       Client cutting state machine (stepCombat, applyServerResult)
  ├── src/app/rules.js        SHARED: places, modes, roofs, bot(), COMBAT_CONFIG,
  │                           segmentClosestPoints(), checkThreadContact(), range(), dist()
  ├── src/app/models.js       Procedural kites/characters, createThreadVisual() (line + mesh ribbon)
  ├── src/app/camera.js       5-mode camera controller + collision push-in + cinematic override
  ├── src/app/district.js     Manewada Chowk OSM-derived 3D world (buildings, terraces, sky, fog)
  ├── src/app/tiles.jsx       Locality selector map / optional tile preview
  ├── src/app/sound.jsx       Audio prefs, IndexedDB import, default clips, speech/synth fallback
  ├── src/app/globals.css     Landing / panel styles        src/app/flight.css  In-flight styles
  └── src/app/layout.tsx      Root metadata/fonts
                 │
                 │  HTTP JSON, same-origin cookies (HttpOnly: `npl` guest pilot, `npl_session` account)
                 ▼
Next.js Route Handlers (Node.js runtime, force-dynamic)
  ├── /api/health   GET  storage probe + metadata (never returns secrets/connection strings)
  ├── /api/auth     GET  me | POST signup, login, logout, updateProfile
  └── /api/play     POST room sync, presence, leaderboard, rooms/lobby, leave, authoritative cuts
                 │
                 ├── Primary: PostgreSQL via Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`)
                 │            when `DATABASE_URL` is set and reachable
                 └── Fallback: process-local Maps (`globalThis.__nplMemStore`, `globalThis.__nplAuthMem`)
                              reported as `storage: "memory"` / `"memory-fallback"`
```

## Client Modules

| Module | Responsibility | Key exports / API |
| --- | --- | --- |
| `rules.js` | Single source of truth shared by client and server. | `places`, `modes`, `roundDurations`, `roofs`, `outfits`, `patterns`, `bot(i, t)`, `COMBAT_CONFIG`, `segmentClosestPoints`, `checkThreadContact`, `range`, `dist` |
| `combat.js` | Explicit sustained cutting state machine; no instant cuts. | `CUT_STATES`, `createCombatState`, `stepCombat`, `applyServerResult`, `getCutBadgeLabel`, `reasonText` |
| `physics.js` | Deterministic fixed-timestep simulation (tested at 30 vs 60 FPS). | `PHYSICS_CONFIG`, `createPhysicsState`, `stepPhysics`, `computeWind` |
| `models.js` | Procedural meshes/materials. | `createThreadVisual(options)` (billboard ribbon mesh + thin line, contact/cut colour & opacity animation, snap animation), kite/character builders |
| `camera.js` | 5 selectable modes; smooth damping; obstacle push-in; timed cinematic override. | `CAMERA_MODES`, `CAMERA_MODE_LABELS`, `createCameraController` -> `setMode`, `cycleMode`, `addInput`, `triggerCinematic`, `clearCinematic`, `update` |
| `engine.js` | Owns the render loop and game state; publishes HUD snapshots. | `createEngine` (mount/destroy), read-only `globalThis.__NPL_DEBUG__.snapshot()` for QA |
| `session.jsx` | React HUD overlay and all input surfaces. | `Session` component; touch sticks call `onChange`; `button.cut` drives hold via pointer events |
| `page.jsx` | Landing, menus, account panel (panel 8), profile. | `authApi`, account UI, URL `?room=`/prefs boot |

## Cutting State Machine (Mandatory Bug A Fix)

States: `IDLE -> SEARCHING -> THREAD_CONTACT -> CUTTING -> CUT_SUCCESS | CUT_FAILED`.

1. **Contact detection** (`checkThreadContact` in `rules.js`): exact 3D closest points between player
   thread `(spool -> kite)` and each rival thread (`segmentClosestPoints`). Contact requires:
   - closest approach distance `<= THREAD_CONTACT_DIST` (2.6 m),
   - crossing angle `>= MIN_CROSSING_ANGLE_DEG` (10 deg),
   - tension `>= MIN_TENSION_TO_CUT` (25),
   - crossing parameters `tA, tB` within `[SEG_T_MIN, SEG_T_MAX]` (0.10 .. 0.98) so cuts happen
     on the thread, not at a hand or the kite.
   Rejections carry explicit reasons: `NO_TARGET`, `TOO_FAR`, `PARALLEL`, `NEAR_HAND`, `LOW_TENSION`.
2. **Searching**: if the nearest threads are within `SEARCH_RANGE_DIST` (13.5 m) or kites within
   `KITE_NEAR_DIST` (12.5 m), state is `SEARCHING` and the UI explains what to fix.
3. **Thread contact**: threads cross validly -> state `THREAD_CONTACT`; the contact point drives
   the 3D spark/highlight and the duel camera framing. A single `X` press here only fails the
   tap check or does nothing; it never cuts.
4. **Cutting**: holding `X` / `K` / `Enter` / touch CUT starts/continues cutting. Progress grows
   with `dt * (angleFactor * tensionFactor) / CLIENT_CUT_DURATION_SEC` (1.35 s base; angle and
   tension speed it up). Releasing `X` after progress > 0.08 fails the attempt (`RELEASED`) and
   sends `cancel`. Losing contact mid-cut fails with `CONTACT_LOST` and sends `cancel`. Switching
   rivals restarts progress at 0. While cutting, the engine syncs every 140 ms.
5. **Online confirmation**: at progress >= 1 the client sets `waitingServer = true` (up to 1.4 s)
   and waits for the server verdict via `applyServerResult`. `hit: true` -> `CUT_SUCCESS`
   ("KAI PO CHE! +100", 100 points, cinematic + rival kite snap); a `rejected`/`contact` verdict
   while waiting -> `CUT_FAILED` with the server's reason text. The server approves after its own
   900 ms hold timer, so approval can arrive before the client bar visually fills.
6. **Offline bots** (no server): progress >= 1 on a bot target approves locally after the full
   hold; non-bot online-only targets fail with "Connecting to server...".
7. **Cooldowns**: 2.5 s success cooldown (`CUT_COOLDOWN_MS`), 0.65 s anti-spam after failure.

### Practice bot pressure
Staying inside a practice rival's thread range starts a server-side pressure timer
(`BOT_PRESSURE_MS = 7500`). After `BOT_PRESSURE_WARN_MS = 1200` the HUD warns
"Raju is sawing your line! Cross & hold X or break away (Ns)". If pressure persists 7.5 s the bot
cuts the player: the victim enters a ~4.9 s relaunch state (`Patang cut! Relaunching...`) during
which combat is blocked (`RELAUNCHING`) and a cinematic plays.

## Thread Visuals (Mandatory Bug B Fix)

`createThreadVisual()` in `models.js` builds each kite thread as a **camera-facing billboard ribbon
mesh** (double-sided, `MeshBasicMaterial`, renderOrder 1) plus a thin companion line. WebGL's
1 px `linewidth` clamp no longer limits visibility. Colours are high-contrast against the hazy sky:
player manjha `#fff7e0` (warm ivory), rivals orange/red (`#ff5a36` / distinct rival palette).
Ribbon opacity is 0.5-0.8 and rises during contact (pulsing) and cutting (amber/orange tint),
then switches to `THREAD_COLORS.cutSuccess` for the snap animation. `engine.js` exposes per-thread
`{ owner, opponent, visible, span, lineColor, ribbonColor, lineOpacity, ribbonOpacity }` in the
debug snapshot; browser tests assert self + bot0 threads are visible with span > 20 m.

## Camera Rig (5 Modes)

`CAMERA_MODES = ["third", "freecam", "kite", "combat", "cinematic"]` with HUD labels
3P / Free / Kite / Duel / Cine:

| Mode | Behaviour |
| --- | --- |
| `third` | Over-the-shoulder rooftop view tracking player and kite |
| `freecam` | Orbitable free-look around the player terrace |
| `kite` | Elevated chase view following the player's kite |
| `combat` | Dynamic duel framing of both kites and the thread crossing point |
| `cinematic` | Timed override for cuts/victory/defeat (1.0-1.05 s on cut events) **or** a persistent slow orbit around the player's kite when picked manually from the HUD |

- `C` cycles `third -> freecam -> kite -> combat -> third`; HUD buttons select any mode including Cine.
- `triggerCinematic({ target, duration, reason, now })` sets a timed override; `update()` auto-exits
  back to `prevMode` when `time >= cinematicUntil` (fixes the old "stuck/frozen camera" bug).
- Manual Cine (`setMode("cinematic")` while not already cinematic) clears the timer and orbits the
  player's kite smoothly; selecting any other mode clears the manual flag.
- Camera collision uses ray/probe push-in against roof geometry; fixed timestep-independent damping.

## Authentication Flow (`/api/auth`)

- **Password hashing**: Node built-in `crypto.scryptSync(password, salt, 64)` with a 16-byte random
  salt per user; stored as `scrypt$<saltHex>$<hashHex>`. Verification uses `crypto.timingSafeEqual`.
  Hashes are never returned by any endpoint (asserted in API tests).
- **Sessions**: 32 random bytes sent once in an `HttpOnly`, `SameSite=Lax` cookie (`npl_session`,
  30-day TTL; `Secure` added automatically for https). Only the SHA-256 hex hash is stored
  (`sessions.token_hash`). Logout deletes the row and clears the cookie.
- **Rate limits** (in-memory per process, 15-minute window): signup 15/IP, login 25/IP and 12 per
  login identifier. Client IP = first `X-Forwarded-For` entry, else `X-Real-IP`, else `local`.
  **Assumption**: deploy behind a proxy that overwrites `X-Forwarded-For` (see RELEASE_CHECKLIST).
- **Endpoints**: `GET /api/auth` -> `{ authenticated, user, storage }`; `POST` with
  `action: signup | login | logout | updateProfile | me`.
- **Validation**: username matches `^[a-z0-9_.-]{3,24}$` after lower-casing (unique), password
  8-128 chars, optional email format-checked and unique, displayName cleaned to <= 24 chars.
  Responses: 400 validation, 401 generic "Invalid username or password." (no user enumeration),
  409 duplicate, 415 wrong content type, 429 with `Retry-After` when rate-limited.
- **UI**: panel 8 "PLAYER PROFILE" lets a guest create an account / sign in / sign out / edit the
  display name. On signup/login the client copies the account display name and current kite/outfit
  style into the browser's guest pilot via `/api/play { action: "save" }`.
- **Not implemented**: email verification, password reset, and server-side foreign-key linkage
  between `users` and `pilots`/`player_stats` (see PROJECT_STATUS.md).

## Server-Authoritative Multiplayer & Cut Validation (`/api/play`)

### Request / response contract
- `POST /api/play` requires `Content-Type: application/json` (415 otherwise) and validates:
  - `mode` 0-6, `place` valid index, `code` `[A-Z0-9]{0,10}`,
  - finite 3-vector `state.p` and `state.k`; for non-spectator states `state.p` must be within 10 m
    of a known rooftop and `dist(state.p, state.k) <= 90`,
  - only `p, k, watch, msg` (<= 90 chars), `wave` are persisted from the client `state`; `tension`
    is taken from the cut intent at evaluation time.
  - malformed payloads return 400. A per-pilot request-per-second limiter returns 429
    ("Rate limit exceeded.").
- Room key: `${place}:${mode}:${code}:${mode === 5 ? round : ""}`. Peers are "fresh" (active in the
  last 5 s) and are hidden from clients for privacy (no `token` field ever leaves the server).
- Bots exist only in modes 0, 3 and 4 (Raju `bot0`; Neha `bot1` in mode 3) and mode 2 is purely
  human multiplayer. `code` rooms are private; `action: "rooms"`/`"lobby"` lists public rooms.

### Anti-instant-cut design
The server never trusts a client claim that it cut an opponent.

1. Client sends `cut: { action: "none" | "start" | "hold" | "cancel", target, progress, tension, contactPoint }`.
   `progress` is ignored by the server; only server-measured elapsed time counts.
2. Legacy payloads that send a top-level `target` without a `cut` object are rejected immediately:
   `status: "rejected"`, `reason: "instant-cut-blocked"`, `hit: false`.
3. `evaluateCut` validates in order:
   - combat allowed (joined, not fresh, not spectating, mode not 1 or 6),
   - `cancel`/`none` clear the session,
   - attacker cooldown: `now - lastHit <= CUT_COOLDOWN_MS` (2500 ms) -> `rejected`/`COOLDOWN`,
   - relaunching: `now - self.cut <= 4500 ms` -> `rejected`/`RELAUNCHING`,
   - anti-teleport: kite moved `> 22 m` since the previous update -> `rejected`/`MOVED_TOO_FAST`,
   - target resolution (`NO_TARGET`, `TARGET_UNAVAILABLE`), victim immunity (`TARGET_IMMUNE`,
     5000 ms after being cut),
   - shared `checkThreadContact()` (same 3D math as the client). No contact deletes the cut
     session and returns `rejected` when out of range, or `status: "contact"` with `progress: 0`
     and the contact reason (`TOO_FAR`, `PARALLEL`, `NEAR_HAND`, `LOW_TENSION`).
4. `cutSession` is stored per `(room, playerId)`: `{ targetId, startedAt, lastUpdateAt }` with TTL
   `CUT_SESSION_TTL_MS = 1800 ms` and idle expiry. Moving away, releasing, switching target or
   letting the TTL lapse discards accumulated progress; resuming via `action: "hold"` starts a new
   session at 0. `action: "start"` after an existing session does not bypass the timer either.
5. Approval: on `action === "hold"` with session elapsed `>= MIN_CUT_DURATION_MS` (900 ms) the server
   sets `hit: true`, clears the session, marks the victim `cut = now` (starting their immunity and
   relaunch window), and awards +100 score and +100 points to the attacker. Early holds return
   `status: "cutting"` with `progress = elapsed / 900`, `serverElapsedMs`, `minDurationMs: 900`.
6. In practice mode, the same evaluator applies bot pressure: if the player stays in a practice
   bot's thread range for `BOT_PRESSURE_MS` (7500 ms), the bot cuts the player (`cut = now`).
7. **PostgreSQL path** wraps room sync / cut evaluation in a transaction with
   `pg_advisory_xact_lock(hashtext(room))` plus `FOR UPDATE` row locks; the in-memory path runs the
   same `evaluateCut` function synchronously against `globalThis.__nplMemStore`.

## Database Schema (`src/db/schema.ts` + `drizzle/0000_init_npl.sql`)

Migration `drizzle/0000_init_npl.sql` was generated by `drizzle-kit generate --name=init_npl` and
applied successfully with `drizzle-kit migrate` against PostgreSQL 17.2 during QA (6 tables,
20 indexes/unique constraints, 1 journal row).

1. **`pilots`** (guest/browser pilot, preserved legacy table)
   - `id` (PK), `token` (unique SHA-256 hash of the `npl` cookie), `name`, `points`, `style` (jsonb),
     `room`, `state` (jsonb), `seen`, `cut`, `last_hit`, `victim`, `score`.
   - Index: `active_room(room, seen)`.
2. **`users`** (registered accounts)
   - `id` (PK), `username` (unique), `email` (unique, nullable), `display_name`, `password_hash`,
     `avatar_style` (jsonb), `created_at`, `updated_at`.
3. **`sessions`** (hashed auth tokens)
   - `id` (PK), `user_id` (FK -> users.id, cascade), `token_hash` (unique, SHA-256),
     `created_at`, `last_seen_at`, `expires_at` (bigint ms), `user_agent`.
4. **`matches`** (room/round records: id, room, place, mode, code, status, created_at, ended_at).
5. **`match_results`** (per-player outcomes; FK to matches cascade, user_id set null;
   unique `(match_id, pilot_id)`).
6. **`player_stats`** (career aggregates per pilot/user; `high_score` index).

**Write paths implemented**: `pilots` (every `/api/play` sync), `users` + `sessions` (`/api/auth`).
**Not yet written**: `matches`, `match_results`, `player_stats` — match completion hooks are NOT
IMPLEMENTED (tables exist and are empty after QA runs).

## Transport & Consistency

- Client syncs via HTTP POST `/api/play` every ~240 ms while idle and every ~140 ms while cutting;
  presence freshness window is 5 s; remote kites are interpolated locally between polls.
- `offset = res.now - (sent + Date.now()) / 2` aligns server time for bot pressure and round timers.
- True WebSockets/Redis pub-sub are NOT IMPLEMENTED (no infra budget); the cut evaluator is
  transport-agnostic and can be reused behind a socket server later.

## QA Instrumentation

- `globalThis.__NPL_DEBUG__.snapshot()` (deleted on engine destroy) returns read-only state:
  `mode, place, code, spectator, freeFlight, t, finished, online, joined, score, roundDur, timeLeft,
  cutState, cutProgress, cutReason, cutMessage, cutBadge, cutAttempts, cutSuccesses, targetId,
  closestKiteDist, closestThreadDist, cameraMode, cameraState, roof, player, kite, tension, len, wind,
  peers, notice, warning, threads[]`. It is used by `test.cjs` and is safe to keep in production builds
  (no secrets; it only exposes what the local client already knows).
