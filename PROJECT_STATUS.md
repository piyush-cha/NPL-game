# Nagpur Patang League — Project Status

Last updated: 2026-12-22 (after verification pass; see `TEST_REPORT.md` and `RELEASE_CHECKLIST.md`).
Environment: Windows 11, Node v22.14.0, Next.js 16.4.6, React 19.2.6, Three.js 0.180, Drizzle ORM
0.45.2, PostgreSQL (`pg` 8.20.0), Chrome 159 headless via `playwright-core` 1.52.0.

## Status Legend
- `VERIFIED`: Implemented and confirmed via automated test/command output in this working tree.
- `PARTIAL`: Implemented with known limitations or missing production-grade validation.
- `BLOCKED`: Waiting on external infrastructure, credentials, hardware, or manual/legal review.
- `NOT IMPLEMENTED`: Planned but not yet built.
- `FAILED`: Tested and failing (none currently).

## Component Matrix

| Area | Status | Notes / Evidence |
| --- | --- | --- |
| Guest Play API (`/api/play`, in-memory) | VERIFIED | Cookie pilot (`npl`, HttpOnly, 1 year), room isolation, presence, leaderboard, private room codes, `rooms`/`lobby`/`leader`/`save`/`leave`, payload validation (400/415/429). 6 API tests + desktop/mobile browser runs against dev server (`storage: "memory"`). |
| Guest Play API (`/api/play`, PostgreSQL) | VERIFIED | Same suite passes against `next start` with `DATABASE_URL` and `storage: "postgres"` on a disposable PostgreSQL 17.2 cluster; pilots/scores/cut timestamps persisted (35 pilots, 9 with score >= 100 after QA). |
| Server-Authoritative Sustained Cut | VERIFIED | `evaluateCut` in `api/play/route.js`: legacy `target` -> `instant-cut-blocked`; 900 ms minimum hold, 1800 ms session TTL, 2500 ms cooldown, 5000 ms victim immunity, 22 m anti-teleport, shared `checkThreadContact`; contact break/release/target switch reset progress; early holds return `cutting` with server progress; approval awards +100 score/points once. Proven by API tests (memory + PG). |
| Client Cutting State Machine (`combat.js`) | VERIFIED | `IDLE -> SEARCHING -> THREAD_CONTACT -> CUTTING -> CUT_SUCCESS/CUT_FAILED` via `stepCombat`; `applyServerResult` finalises online verdicts; badges/reason text. 6 unit tests cover tap-never-cuts, hold progress, server wait, contact loss/release, target switch, verdict handling. Browser tests confirm tap spam scores 0 and hold-to-cut succeeds on desktop and touch. |
| Thread Contact Math (`rules.js`) | VERIFIED | Exact 3D `segmentClosestPoints` + `checkThreadContact` (2.6 m, 10 deg, tension >= 25, crossing params 0.10-0.98) with explicit reasons (`NO_TARGET`, `TOO_FAR`, `PARALLEL`, `NEAR_HAND`, `LOW_TENSION`). Shared by client and server; 4 unit tests + API cases. |
| Thread Rendering (Bug B) | VERIFIED | `createThreadVisual` in `models.js`: camera-facing ribbon mesh + thin line, player `#fff7e0` / rival `#ff5a36`, contact/cutting tint and snap colours. Snapshot asserts visible spans (self 28.72 m, bot0 30.55 m); screenshots 06-15 show both threads clearly. |
| Physics | VERIFIED | Fixed-timestep deterministic simulation (`stepPhysics`, `computeWind`), rooftop bounds/line/tether/tension clamps; 30 vs 60 FPS determinism test. |
| Camera Rig (5 modes) | VERIFIED | `third`, `freecam`, `kite`, `combat`, `cinematic`; HUD buttons + `C` cycle; timed cinematic override auto-recovers; manual `Cine` is a persistent slow kite orbit (fixed during QA). Verified in desktop browser test + screenshots 09-11. Real-GPU feel not evaluated. |
| Desktop & Mobile Controls | VERIFIED (emulated) | Keyboard/mouse on desktop; portrait 390x844 touch emulation with two sticks (deadzone 0.14) and hold CUT button driven by real CDP touch events. Real phones/landscape untested (`PARTIAL`). |
| Pause / Exit | VERIFIED | Escape veil with Resume, "Back to menu" exits and destroys `__NPL_DEBUG__` and engine resources. |
| Real Account Auth API (`/api/auth`) | VERIFIED | `signup`, `login`, `logout`, `me`, `updateProfile`; scrypt (16-byte salt, 64-byte key) + `timingSafeEqual`; SHA-256 hashed 30-day session tokens in `HttpOnly`, `SameSite=Lax` cookies; validation; generic 401; 409 duplicates; 429 rate limits (15 signup/IP, 25 login/IP, 12/identifier per 15 min); memory and PostgreSQL storage. |
| Account UI | VERIFIED | Panel 8 "PLAYER PROFILE": create account, sign in/out, alert errors, header `@username • LV. n`; sign-out resets the form to Sign-in mode; `next/image` avatar loads in dev and production. |
| Account ↔ Pilot Linkage | NOT IMPLEMENTED | Signup/login copies display name and style into the current browser's guest pilot via `save`. `users` rows are not linked to `pilots`, and progress does not follow a user to a new browser/device. |
| Database Schema & Migration | VERIFIED | `src/db/schema.ts` defines `pilots`, `users`, `sessions`, `matches`, `match_results`, `player_stats` (PKs, FKs, unique constraints, indexes). `drizzle/0000_init_npl.sql` generated with `drizzle-kit generate` and applied with `drizzle-kit migrate` on PostgreSQL 17.2: 6 tables, 20 indexes, 1 journal row. |
| Match History & Career Stats Persistence | NOT IMPLEMENTED | `matches`, `match_results`, `player_stats` exist but have no write/read hooks (0 rows after QA). |
| In-Memory Fallback | VERIFIED | Full functional parity for `/api/play` and `/api/auth` in one Node process when `DATABASE_URL` is absent/unreachable; reported as `storage: "memory"` or `"memory-fallback"`. Data resets on restart. |
| Real-Time Transport | PARTIAL | Server-authoritative HTTP polling (~240 ms idle, 140 ms while CUTTING) with client interpolation. No WebSocket/SSE or Redis pub-sub. |
| Distributed Rate Limiting / Multi-Instance Scaling | BLOCKED / NOT IMPLEMENTED | Cut sessions, rate limits and memory fallback live in `globalThis`. Horizontal scaling needs Redis or equivalent shared state. |
| Auth Rate-Limit Trust Boundary | PARTIAL | Client IP comes from the first `X-Forwarded-For` entry (fallback `X-Real-IP`). Must deploy behind a proxy that overwrites XFF; otherwise throttling can be bypassed. Tests use per-client synthetic XFF for isolation. |
| Email Verification / Password Reset | NOT IMPLEMENTED | No email provider (₹0 budget). |
| Audio & Memes | PARTIAL | `public/audio/makar-sankranti.mp3` + 12 meme clips (incl. explicit `punjabi-gaali*.mp3`) exist and load without 404s; `memes: true` default. Licensing/rights are NOT verified (public-launch blocker). |
| Performance (Real GPU) | BLOCKED / PARTIAL | No hardware-GPU measurement. Headless SwiftShader software WebGL reached only 3.4-4.6 rAF fps (informational; not representative of real GPUs). Bundle/memory budgets not measured. |
| Automated Tests | VERIFIED | `npm run test:logic`: 14/14 pass. `npm run test:e2e`: 8/8 pass on dev memory server, 8/8 pass on production build + PostgreSQL. `npm run lint`, `npm run typecheck`, `npm run build`, `npm audit --omit=dev` (0 vulnerabilities) all pass. |
| Project Documentation | VERIFIED | `PROJECT_STATUS.md`, `ARCHITECTURE.md`, `TASK_BOARD.md`, `BUGS.md`, `DECISIONS.md`, `TEST_REPORT.md`, `RELEASE_CHECKLIST.md`, `COMPETITORS.md`, `README.md`. |
| Public Production Security Review | BLOCKED | Privacy policy, terms, CAPTCHA/abuse controls, chat moderation, real-device QA and production DB runbook review still required before public launch. |

## Known Limitations
1. Without `DATABASE_URL` (or if PostgreSQL is unreachable) `/api/play` and `/api/auth` fall back to
   process memory; this is convenient for local/LAN testing but does not persist across restarts.
2. Flight state (`p`, `k`) is validated for bounds/rooftop proximity/thread length and anti-teleport
   delta, but not simulated from raw inputs on the server.
3. The PostgreSQL verification used a disposable local PostgreSQL 17.2 cluster (`trust` auth, no
   TLS/backups/load). Production deployments must configure TLS, credentials, backups and
   `drizzle-kit migrate` against their own database.
4. Accounts authenticate against `users`/`sessions`, but game progression stays on the browser's
   `pilots` row (cookie `npl`); there is no server-side FK between them yet.
5. Audio assets and embedded third-party maps (OSM tiles, Google Maps iframes, optional Cesium
   preview) carry external usage/licensing terms that must be reviewed for public traffic.
6. `drizzle.config.json` in the repo contains a local development URL, not an environment variable;
   use an env-based or temporary config when migrating other databases.

## Next Priorities (see `TASK_BOARD.md`)
- Decouple audio defaults from unverified clips (set `memes` off by default or replace assets).
- Link accounts to persistent progression + write match results/stats.
- Harden proxy trust (XFF) + add privacy/terms/moderation before public launch.
- Real-device performance and mobile landscape pass; WebSocket transport for competitive play.
