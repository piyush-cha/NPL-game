# Nagpur Patang League — Architecture Decisions

## ADR-001: Zero-Dependency Auth Using Node `crypto.scryptSync`
- **Status**: Accepted
- **Context**: The project has a ₹0 budget, avoids unnecessary native C++ dependencies (`bcrypt`, `argon2`) that complicate Windows builds, and needs real password hashing and session security.
- **Decision**: Use Node.js built-in `crypto.scryptSync` with per-user 16-byte random salts, `timingSafeEqual` verification, and SHA-256 hashed 32-byte random session tokens in `HttpOnly`, `SameSite=Lax` cookies.
- **Consequences**: Zero extra npm packages, reliable across Windows/Linux/Docker, strong resistance to rainbow tables and timing attacks. Password reset via email remains out of scope until an SMTP provider is added.

## ADR-002: Additive Drizzle Schema Preserving `pilots`
- **Status**: Accepted
- **Context**: Existing guest gameplay, cookies, and leaderboards depend on the `pilots` table.
- **Decision**: Keep `pilots` untouched and add `users`, `sessions`, `matches`, `matchResults`, and `playerStats` as separate relational tables with foreign keys and unique indexes.
- **Consequences**: Existing guest sessions keep working with zero breaking migration risk. Registered accounts can be linked to `matchResults` and `playerStats` cleanly.

## ADR-003: Seamless In-Memory Fallback When PostgreSQL Is Unavailable
- **Status**: Accepted
- **Context**: Local development and CI/browser smoke tests often run on machines without a live PostgreSQL server or `.env` `DATABASE_URL`.
- **Decision**: Keep `db: null` when `DATABASE_URL` is absent and catch transient DB connection errors in `/api/play`, `/api/auth`, and `/api/health`, falling back to process-local `globalThis` Maps with explicit `storage: "memory" | "memory-fallback"` labels.
- **Consequences**: Developers can run and test full multiplayer and auth flows immediately. Production deployments must configure PostgreSQL (and report `storage: "postgres"`).

## ADR-004: Server-Authoritative Sustained Cut Validation
- **Status**: Accepted
- **Context**: Bug A allowed pressing `X` to cut an opponent immediately via a single-shot client `target` claim.
- **Decision**: Enforce a shared 3D thread-segment crossing check (`checkThreadContact` from `src/app/rules.js`) plus a server-tracked `cutSession` requiring sustained hold (`MIN_CUT_DURATION_MS = 900`, just below the client's `1100-1350ms` bar to tolerate polling jitter) and reject legacy instant `target` claims.
- **Consequences**: Eliminates instant-cut exploits over both UI and raw HTTP requests while remaining responsive over `~240ms` HTTP polling.

## ADR-005: HTTP Polling With Shared Rules Over Unprovisioned WebSockets
- **Status**: Accepted
- **Context**: Next.js App Router does not host persistent stateful WebSocket servers out of the box, and no external realtime SaaS is budgeted (₹0).
- **Decision**: Keep `~240ms` HTTP polling for `/api/play` with server-side cut session tracking, room pruning, and client interpolation. While the local combat state is `CUTTING` the engine tightens the sync cadence to `~140ms` so server approval lands quickly.
- **Consequences**: Works on standard Node Next.js deployments with zero extra infrastructure. For competitive high-tick rooms at scale, a dedicated WebSocket service + Redis pub/sub can replace the transport layer without changing `src/app/rules.js`.

## ADR-006: Disposable Portable PostgreSQL for Real-Database QA
- **Status**: Accepted
- **Context**: Docker, WSL Postgres, and admin-level Windows service installation were unavailable in the QA environment, but the PostgreSQL/Drizzle path needed real verification rather than being reported as untested.
- **Decision**: Download the official portable PostgreSQL 17.2 Windows x64 zip from EnterpriseDB into the approved temp directory (`%TEMP%\opencode\pgsql`), initialise a throwaway cluster on `127.0.0.1:55432` with `trust` auth and database `npl_qa`, apply the generated migration with `drizzle-kit migrate` using a temporary `drizzle.qa.config.json` (removed afterwards), and run `next start` with `DATABASE_URL` pointing at it. All binaries and data stay outside the repository.
- **Consequences**: The production build + Drizzle migration + `/api/play` + `/api/auth` are verified against real PostgreSQL (see `TEST_REPORT.md`). The setup is trust-auth, single-node, no TLS/backups — it proves correctness, not production hardening. Production deployments still need their own TLS database and an env-based Drizzle config (the repo's `drizzle.config.json` hard-codes a local URL).

## ADR-007: Synthetic Per-Client `X-Forwarded-For` in E2E Tests
- **Status**: Accepted
- **Context**: `/api/auth` rate-limits signup (15/IP/15 min) and login (25/IP/15 min) using the first `X-Forwarded-For` entry. Repeated E2E runs (and the 6+ throwaway clients each run creates) exhausted one shared `127.0.0.1` bucket, making tests flaky.
- **Decision**: Give every API cookie-jar client and browser context in `test.cjs` a unique synthetic `X-Forwarded-For` (`10.x.y.z`). Document that production must sit behind a reverse proxy that overwrites `X-Forwarded-For` / `X-Real-IP`.
- **Consequences**: E2E runs are deterministic and the limiter still protects real users. **Risk**: if the app is exposed directly, clients can spoof XFF to bypass throttling. Fixing `getClientIp()` to trust only the proxy-appended hop is tracked as T-19 / `RELEASE_CHECKLIST.md` P0.

## ADR-008: Narrow Console-Noise Filter for Third-Party Map Embeds
- **Status**: Accepted
- **Context**: The embedded Google Maps iframes (Select Location optional preview) emit cross-origin CORS / `net::ERR_FAILED` console errors in headless Chrome (8 desktop, 4 mobile). These are not first-party defects, but a blanket "ignore all console errors" would hide real game errors.
- **Decision**: `test.cjs` classifies a console error as third-party noise only when its source URL host is `google.com` / `googleapis.com` / `gstatic.com` or the text matches Google Maps embed URLs. Every other console error or page exception fails the browser tests, and the count of ignored entries is printed.
- **Consequences**: First-party console hygiene remains enforced (zero errors on desktop and mobile). If the Google embed is removed or the key is unset, the filter simply matches nothing. OSM tile requests were not found to produce console errors.

## ADR-009: Manual "Cine" Camera as a Persistent Slow Kite Orbit
- **Status**: Accepted
- **Context**: The 5th camera mode (`cinematic`) was designed as a timed override for cuts/victory/defeat, so selecting "Cine" manually from the HUD left `cinematicTarget` at the default origin `(0,0,0)` and framed the ground permanently.
- **Decision**: Keep `triggerCinematic()` / auto-expiry for event cinematics, and add `manualCinematic` + `manualCineOffset`: calling `setMode("cinematic")` from another mode starts a slow orbit (`t * 0.22`) around the player's kite with no expiry; choosing any other mode, `clearCinematic()`, or `triggerCinematic()` clears the manual flag. `C` cycling covers the other four modes.
- **Consequences**: All 3P / Free / Kite / Duel / Cine buttons do something meaningful and the mode is persistent until changed; event cinematics still return to `prevMode` automatically (verified by the desktop browser test).

## ADR-010: Server Approval Timing vs Client Progress Bar
- **Status**: Accepted
- **Context**: The client bar is tuned for feel (`CLIENT_CUT_DURATION_SEC = 1.35` base, sped up by crossing angle and tension; `CUT_DURATION_MS = 1100`), while the server minimum hold is shorter (`MIN_CUT_DURATION_MS = 900`) to tolerate HTTP polling jitter.
- **Decision**: The client never awards an online cut from its own progress. At `progress >= 1` it sets `waitingServer = true` (max 1.4 s) and applies only the server verdict. Because the server timer starts when the first `hold` arrives and is shorter, approval can arrive while the client bar is still visually short of 100%. E2E drivers therefore poll `__NPL_DEBUG__.snapshot()` and hold while the state is `CUTTING`, releasing on `CUT_FAILED`/`IDLE`/relaunch, rather than asserting any fixed hold duration.
- **Consequences**: Online cuts remain responsive and cheat-resistant; unit tests pin the client timing (progress fills before success, waits for server verdict) and API tests pin the server minimum (early hold -> `cutting`, >= 900 ms -> `approved`).

## ADR-011: Defer URL/Settings Application to `requestAnimationFrame` on Mount
- **Status**: Accepted
- **Context**: Reading `localStorage` prefs and URL query params (`?room=`) synchronously in a mount effect and calling `setState` tripped the `react-hooks/set-state-in-effect` lint rule, while reading them during render would cause SSR hydration mismatches.
- **Decision**: Apply stored prefs + URL params inside a single `requestAnimationFrame` callback scheduled from the mount effect (with cleanup cancelling the frame) in `page.jsx`. Input for the engine is kept ref-backed and read via `getInput()` in `session.jsx`.
- **Consequences**: `npm run lint` passes with zero warnings and SSR markup matches the first client render; no behavioural regression observed in the browser tests.
