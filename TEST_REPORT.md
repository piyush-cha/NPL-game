# TEST_REPORT.md — Nagpur Patang League

Test date: 2026-12-22
Environment: Windows 11, Node v22.14.0, Chrome 159.0.8154.108 (headless, `playwright-core` 1.52.0),
Next.js 16.4.6 (Turbopack build), React 19.2.6, Three.js 0.180, Drizzle ORM 0.45.2, `pg` 8.20.0.
Legend: `VERIFIED`, `PARTIAL`, `BLOCKED`, `NOT IMPLEMENTED`, `FAILED`.

## 1. Verdict Summary

| Gate | Command | Result | Status |
| --- | --- | --- | --- |
| Lint | `npm run lint` | exit 0, 0 errors, 0 warnings | VERIFIED |
| Typecheck | `npm run typecheck` | exit 0 | VERIFIED |
| Production build | `npm run build` | exit 0; routes `/`, `/icon.svg` static; `/api/health`, `/api/auth`, `/api/play` dynamic | VERIFIED |
| Unit tests | `npm run test:logic` | 14 tests, 14 pass, 0 fail (152 ms) | VERIFIED |
| E2E on dev server (in-memory store) | `npm run test:e2e` -> `http://localhost:3000` | 8/8 pass (finals: 6 API + desktop 63.8 s + mobile 37.7 s) | VERIFIED |
| E2E on production build + real PostgreSQL | `TEST_ORIGIN=http://localhost:3100 node test.cjs` | 8/8 pass; `/api/health` -> `storage: "postgres"` | VERIFIED |
| Drizzle migration on real PostgreSQL | `npx drizzle-kit migrate` against PostgreSQL 17.2 | "migrations applied successfully!"; 6 tables + journal | VERIFIED |
| Dependency audit (prod deps) | `npm audit --omit=dev` | 0 vulnerabilities | VERIFIED |
| Real-GPU frame rate / performance budget | (not measured; headless SwiftShader only) | 3.4-4.6 rAF fps on software rasterizer, informational | PARTIAL / BLOCKED |
| Load / concurrency (50+ players, multi-instance) | (not run) | none | NOT IMPLEMENTED |

Final combined run: `npm test` (`test:logic && test:e2e`) exited 0 for both stages.

## 2. Artifacts

QA artifacts live outside the repository in `C:\Users\PIYUSH\AppData\Local\Temp\opencode\`:

- `npl-qa\final-logic.log`, `npl-qa\final-e2e-dev.log` — final `npm test` run on the dev server (memory store).
- `npl-qa\e2e-pg-full2.log` — full E2E run against `next start -p 3100` with `storage: "postgres"`.
- `npl-qa\e2e-full2.log` — earlier full E2E run on the dev server.
- `npl-qa\01-landing.png` ... `16-mobile-cut-success.png` — screenshots produced by the browser tests
  (landing, account panel signed-in/error, in-game desktop, cutting at 21%, KAI PO CHE + 100 pts,
  cameras Kite/Duel/Cine, mobile landing/launchpad/in-game/cutting 33%/cut success).
- `pgsql\` — disposable portable PostgreSQL 17.2 binaries + data directory used for the DB run
  (official EnterpriseDB Windows x64 binaries, extracted to temp; not part of the project).
- `npl-qa\explore-ui.cjs` — exploratory UI probe used during development.

## 3. Unit Tests (`tests/logic.test.mjs`, 14 pass)

Run: `npm run test:logic` -> `node --experimental-default-type=module --test tests/logic.test.mjs`.

1. `shared rules data stays consistent` — `COMBAT_CONFIG` sanity, bot ids/names, roof references.
2. `segmentClosestPoints finds exact intersection of crossing segments` — exact 3D intersection point,
   t parameters, 90 deg angle, zero distance.
3. `segmentClosestPoints handles skew, parallel and endpoint cases` — closest points and clamps.
4. `checkThreadContact accepts a clean crossing above minimum tension` — contact true, point, angle.
5. `checkThreadContact returns explicit rejection reasons` — `LOW_TENSION`, `TOO_FAR`, `PARALLEL`,
   `NEAR_HAND`, `NO_TARGET`.
6. `stepCombat never cuts on a single press: IDLE -> SEARCHING -> THREAD_CONTACT` — tap press does not
   start cutting or success.
7. `stepCombat sustained hold fills progress and only then succeeds (offline bot)` — progress builds
   over time, `CUT_SUCCESS` only at full bar, cooldown afterwards.
8. `stepCombat online cuts wait for server approval instead of succeeding locally` — `waitingServer`
   with `requestServerCut`, no local success.
9. `stepCombat contact loss and releasing X cancel progress` — `CONTACT_LOST` / `RELEASED`, cancel
   payload, progress 0.
10. `stepCombat switches target safely and restarts cut progress` — new target restarts at 0.
11. `applyServerResult handles approval, rejection, contact break and ignores idle rejections` —
    `CUT_SUCCESS`, `CUT_FAILED`, reason text, badge labels (`KAI PO CHE`, `CUT FAILED`, etc.).
12. `physics is deterministic and fixed-timestep independent` — 30 FPS vs 60 FPS stepping agrees.
13. `physics enforces rooftop bounds, line limits, tether and tension clamps` — movement stays on
    roof, line length bounds, jump/tether, wind clamps, drone bounds.
14. `dist helper is Euclidean 3D distance`.

## 4. E2E Suite (`test.cjs`, 8 tests)

Run prerequisites: a server at `TEST_ORIGIN` (default `http://localhost:3000`) and a local
Chrome/Chromium (`CHROME_PATH` overrides the auto-detected path). Each API client and browser
context sends a unique synthetic `X-Forwarded-For` so auth rate-limit buckets (15 signup / 25 login
per IP per 15 min) never collide across clients or repeated runs.

### 4.1 API tests (6) — dev memory store AND production PostgreSQL

| # | Test | Key assertions | Dev (ms) | Postgres prod (ms) |
| --- | --- | --- | --- | --- |
| 1 | Health endpoint | `ok: true`, `auth: "scrypt-httpOnly-session"`, `realtime: "http-poll-authoritative"`, `storage` in `memory/postgres/memory-fallback`, timestamp + uptime | 21 | 11 |
| 2 | Auth lifecycle | unauthenticated `me`; 400 on 2-char username, short password, bad email; signup 201 + lower-cased username + `npl_session` (`HttpOnly`, `SameSite=lax`) + no `scrypt$`/`passwordHash` in response; duplicate username and email 409; logout clears cookie; generic 401 `Invalid username or password.` for wrong password and unknown user; login by username (case-insensitive) and by email; `updateProfile` 401 without session and 200 with; unknown action 400; `text/plain` 415 | 730 | 480 |
| 3 | Presence, room isolation, legacy cut block | A and B share a private room and see each other (`others[0].id`, `playerCount 2`, `isPrivate true`); no `token` in `you`/`others`; C with different place or room code sees 0; A's next poll sees B; legacy `target` claim returns `hit: false`, `status: "rejected"`, `reason: "instant-cut-blocked"`, victim `cut` unchanged, score 0 | 129 | 68 |
| 4 | No-contact cuts + payload validation | empty target -> `rejected`/`NO_TARGET`; bot target in mode 2 -> `TARGET_UNAVAILABLE`; far threads with claimed `progress: 1` -> `rejected`/`TOO_FAR`, progress 0, score 0, victim uncut; low tension crossing -> `contact`/`LOW_TENSION`; invalid mode 400; kite 200 m up 400; player 500 m from roof 400; `text/plain` 415 | 259 | 92 |
| 5 | Sustained hold required (real players) | New `hold` with claimed `progress: 1` -> `cutting`, progress 0, `serverElapsedMs < 150`, `minDurationMs 900`; after ~320 ms -> still `cutting`, `0.2 < progress < 1`, no score; after >= 900 ms -> `approved`, `hit: true`, +100 score/points, `victim` set, `lastHit > 0`; victim poll shows `cut` timestamp; immediate retry -> `rejected`/`COOLDOWN`; cut victim counter-cutting -> `rejected`/`RELAUNCHING`. Approved after **1039-1048 ms** (dev) / **1024-1029 ms** (PG) | 1171 | 1078 |
| 6 | Contact break discards progress | start -> cutting; ~380 ms hold progress > 0.15; victim moves kite 18 m away (within 22 m anti-teleport) to break the crossing; after >= 900 ms holding -> `status: "contact"`, `reason: "TOO_FAR"`, progress 0, `hit: false`, score 0; victim returns; attacker resumes with `hold` -> new session progress 0, `serverElapsedMs < 150`; fresh >= 900 ms hold -> `approved`, +100 | 2140 | 2085 |

### 4.2 Browser test — desktop 1366x768 (headless Chrome, software WebGL)

Result: **PASS** in dev (63.8 s) and production+PostgreSQL (54.7 s). Steps verified:

1. **Landing**: title/PLAY NOW visible; profile shows `Kite Rookie`; avatar `<img>` loads through
   `/_next/image?url=%2Fplayer.jpg&w=128&q=75` with `naturalWidth > 0` (test waits for decode).
2. **Account UI**: opens `.profile` -> panel `PLAYER PROFILE` -> `Create account` -> fills username,
   optional email, password -> submit -> "Signed in as" with `@username`; header shows
   `@username • LV. 1`; `npl_session` cookie is `HttpOnly` + `SameSite=Lax`; `GET /api/auth` returns
   the user.
3. **Account errors**: sign out returns the form to Sign-in mode and clears the header handle;
   duplicate signup shows `role="alert"` "already exists"; wrong password shows
   "Invalid username or password."; correct login succeeds again.
4. **Private room (mode 2, no rivals)**: `GAME MODES` -> `Multiplayer Rooftop` -> private code ->
   `Choose rooftop` -> `Start flying`; snapshot online, mode 2, code matches, 0 peers; one `x` press
   -> `CUT_FAILED`, reason `NO_TARGET`, badge `CUT FAILED`, widget text "No rival in sky", attempts 1,
   cutSuccesses 0, score 0; recovers to `IDLE` after the 0.65 s fail cooldown.
5. **Pause / exit**: `Escape` -> "Flight paused" + "Resume" button; `Escape` resumes; `Escape` then
   "Back to menu" returns to landing and deletes `__NPL_DEBUG__`.
6. **Kite Battle (mode 0, practice rival Raju)**: Raju BOT appears; exactly one `<canvas>`; both
   threads visible with span > 20 m (`self`: span 28.72 m, `#fff7e0`, ribbon opacity > 0.3;
   `bot0`: span 30.55 m, `#ff5a36`); headless rAF rate 4.2 fps (informational only).
7. **Tap spam cannot cut**: 8 rapid `x` presses -> score 0, `cutSuccesses 0`, never `CUT_SUCCESS`
   (observed state `SEARCHING`, `attempts 1`).
8. **Sustained hold-to-cut (closed loop)**: `holdCut` polls the snapshot; when `THREAD_CONTACT` it
   presses and holds `x` with no steering, releases on failure/relaunch, and asserts approval. Final
   dev run: approved after 12.3 s wall time with **1 bot counter-cut relaunch** (max client progress
   0.213); production+PG run: approved after 2.65 s with 0 relaunch cycles. `THREAD_CONTACT` and
   `CUTTING` were both observed; `KAI PO CHE` announcement captured in polled snapshots (transient
   2.4 s notice); score 100, `cutSuccesses 1`; HUD text contains `100 pts`; screenshot 08 shows
   KAI PO CHE + "KAI PO CHE! +100" and 100 pts.
9. **Cinematic recovery**: cut cinematic focus expires and `cameraMode` returns to `third` within 6 s.
10. **Five camera modes**: HUD buttons Free/Kite/Duel/Cine/3P switch to `freecam`, `kite`, `combat`,
    `cinematic`, `third`; manual `Cine` stays `cinematic` after 900 ms (persistent showcase orbit);
    `c` key cycles `freecam -> kite -> combat -> third`.
11. **Console hygiene**: zero first-party console errors or page exceptions. 8 third-party console
    errors originating inside the cross-origin Google Maps embed iframes
    (`maps.googleapis.com` CORS / `net::ERR_FAILED`, source host `google.com`) are counted separately
    and ignored by an explicit host/text filter in `wireConsole`.

### 4.3 Browser test — mobile 390x844 (touch emulation, DPR 2)

Result: **PASS** in dev (37.7 s) and production+PostgreSQL (63.3 s).

- Landing renders (screenshot 12), PLAY NOW -> launchpad (13) -> Start flying; touch CUT button
  visible at (319,713) with 59x59 px box fully on-screen; two `.stick` controls (WALK, STEER) present.
- Genuine CDP touch events (`Input.dispatchTouchEvent` touchStart/touchEnd at the CUT button center)
  held while `THREAD_CONTACT`: `CUTTING` reached, max client progress 0.209, approved after 27.7 s
  (dev final) / 52.9 s (PG run); HUD shows `100 pts`; screenshots 15/16 show the cutting glow (33%
  in the earlier run) and success state.
- Zero first-party console errors; 4 third-party map-iframe console errors ignored.
- **Note on variance**: hold-to-cut wall time varies (2.6 s - 14.5 s desktop, 6.7 s - 52.9 s mobile
  across runs) because bot kite motion is wall-clock driven and a 7.5 s continuous proximity lets
  the bot counter-cut the player (~4.9 s relaunch). The driver handles this loop.

## 5. PostgreSQL Verification (previously BLOCKED, now VERIFIED on a disposable local cluster)

Setup (all in temp, nothing added to the repo):

1. Downloaded official EnterpriseDB PostgreSQL 17.2 Windows x64 binaries (portable zip, 296.9 MB)
   to `pgsql\`, extracted with `tar.exe`.
2. `initdb -D pgdata -U postgres --auth=trust -E UTF8 --locale=C`, started on `127.0.0.1:55432`,
   created database `npl_qa`.
3. Applied the generated migration with Drizzle Kit: `npx drizzle-kit migrate --config=drizzle.qa.config.json`
   (temp config with `out: ./drizzle` and the QA URL; removed afterwards) ->
   `migrations applied successfully!`.
4. Started the production build: `DATABASE_URL=postgresql://postgres@127.0.0.1:55432/npl_qa npx next start -p 3100`.
   `/api/health` returned `"storage": "postgres"`.
5. Ran the full `test.cjs` suite against `http://localhost:3100`: **8/8 pass** (log `e2e-pg-full2.log`).

Schema objects observed with `psql`:

- Tables: `public.pilots`, `public.users`, `public.sessions`, `public.matches`,
  `public.match_results`, `public.player_stats`, `drizzle.__drizzle_migrations`.
- 20 indexes / unique constraints (e.g. `pilots_token_unique`, `users_username_unique`,
  `users_email_unique`, `sessions_token_hash_unique`, `active_room`,
  `match_results_match_pilot_idx`, `player_stats_user_id_unique`).
- Journal: 1 row, hash `d0e0e0ea1f1cc60ff8496d08f506de1be7dbb061657a20629151b30bccc0f332`.

Rows after the production+PG E2E run:

| Table | Rows | Notes |
| --- | --- | --- |
| `users` | 4 | e.g. `ui_mxy6tvy4ycb`; password hash prefix `scrypt$...`, length 168 |
| `sessions` | 7 | 64-char hex token hashes, future `to_timestamp(expires_at/1000)`, user-agent stored |
| `pilots` | 35 | rooms, scores, `cut` timestamps and SHA-256 token hashes stored |
| `pilots` with `score >= 100` | 9 | cuts approved and persisted across requests |
| `matches`, `match_results`, `player_stats` | 0 | tables exist; match-end write hooks are NOT IMPLEMENTED |

Cleanup: production server PID stopped, PostgreSQL stopped with `pg_ctl -m fast stop`. The dev
server on port 3000 was left running in its original in-memory mode.

## 6. Defects Found and Fixed During Verification

| Defect | Where | Fix | Evidence |
| --- | --- | --- | --- |
| Manual HUD `Cine` mode aimed the camera at world origin on the ground with no active cinematic target | `src/app/camera.js` | `manualCinematic` flag + persistent slow orbit around the player's kite until the mode changes; `clearCinematic` resets it | Desktop test "manual Cine mode must persist"; screenshots 11-camera-cine.png |
| Sign out left the account form stuck in "Create account" mode | `src/app/page.jsx` (`signOut`) | Reset `authMode` to `"login"` and clear password on sign-out | Desktop test switches back to Sign in and logs in again |
| Desktop E2E raced the transient 2.4 s KAI PO CHE notice and the next-tick HUD publish | `test.cjs` | Assert the notice from polled snapshots; wait for `100 pts` in DOM | Final runs pass |
| Desktop E2E raced avatar image decode on production server | `test.cjs` | Wait for `img.complete && naturalWidth > 0` | Production+PG run passes |
| Repeated E2E runs exhausted the real signup rate limit (15/15 min/IP) | `test.cjs` | Each simulated client/context uses its own synthetic `X-Forwarded-For` | Final runs deterministic; limiter itself verified by 429 response observed during debugging |
| Bot relaunch counter reported poll count (72) instead of relaunch events | `test.cjs` | Count `false -> true` transitions of relaunching state | Final dev log: "relaunch cycles 1" |

## 7. Not Verified / Known Gaps (honest status)

- **Real GPU performance**: only headless Chrome with SwiftShader software rendering was available
  (3.4-4.6 rAF fps). No hardware-GPU FPS, frame-time distribution, memory or bundle-size budget
  measurement was performed. `PARTIAL` / `BLOCKED` on real-device hardware.
- **Real phones / landscape touch**: only emulated 390x844 portrait touch was exercised. Landscape
  narrow touchscreens and real iOS/Android browser quirks are untested. Screenshots show minor
  portrait crowding: the `Kite Battle` HUD pill overlaps the live map card, and the wind panel
  overlaps the `Raju • BOT` tag slightly.
- **Match history / career stats persistence**: `matches`, `match_results`, `player_stats` are
  created by the migration but no code writes them (`NOT IMPLEMENTED`).
- **Accounts and pilots are not linked server-side**: signup/login copies display name and style
  into the browser's guest pilot via `save`; progress is still tied to the `npl` cookie, so a user on
  a new device/browser gets a fresh pilot. `NOT IMPLEMENTED`.
- **Email verification / password reset**: `NOT IMPLEMENTED` (no email provider).
- **WebSockets / Redis**: `NOT IMPLEMENTED`; transport is HTTP polling (~240 ms idle / 140 ms while
  cutting) with in-process cut sessions and rate limits. Multi-instance deployment needs a shared
  store and sticky/advisory-lock-aware DB usage (PostgreSQL advisory lock verified only on one node).
- **Abuse / moderation**: free-text `msg` (<= 90 chars) is stored and shown to peers with no
  moderation/profanity filter; no CAPTCHA. Privacy policy / terms absent.
- **Rate-limit trust boundary**: auth and play rate limits trust `X-Forwarded-For` (first entry) or
  `X-Real-IP`. Tests rely on this with synthetic values; production must sit behind a proxy that
  overwrites these headers or scripted clients can rotate XFF to bypass limits.
- **PostgreSQL QA scope**: disposable local cluster with `trust` auth, no TLS, no connection pool
  limits/backups/load tests. `drizzle.config.json` in the repo still hard-codes a local URL; use a
  temporary/env-based config for other databases.
- **Audio licensing**: `public/audio/makar-sankranti.mp3` and 12 clips under `public/audio/memes/`
  (including `punjabi-gaali*.mp3` with explicit lyrics) exist and load without 404s, but their
  licensing/usage rights are unverified. `memes: true` is the default in `page.jsx`.
- **Third-party embeds**: the embedded Google Maps iframes emit cross-origin CORS/network console
  errors in headless Chrome (8 desktop, 4 mobile); they are not first-party errors and were filtered
  by a narrow host/text rule. OSM tile usage policy applies for production traffic.
- **Unused dev dependency**: `@sparticuz/chromium` is still listed in `package.json` dependencies even
  though `test.cjs` now uses `playwright-core` with local Chrome/Chromium.

## 8. How to Reproduce

```powershell
# 1. Static gates
npm run lint
npm run typecheck
npm run build

# 2. Deterministic logic tests (no server needed)
npm run test:logic

# 3. E2E against a running server (default http://localhost:3000)
npm run dev            # in one terminal
npm run test:e2e       # in another; optional: $env:TEST_ORIGIN="http://localhost:3100"

# 4. Focused runs
$env:E2E_ONLY="API"; node test.cjs          # 6 API tests only
$env:E2E_ONLY="desktop"; node test.cjs      # desktop browser test only
$env:E2E_ONLY="mobile"; node test.cjs       # mobile touch test only

# 5. PostgreSQL path (using your own PostgreSQL)
$env:DATABASE_URL="postgresql://user:pass@127.0.0.1:5432/dbname"
npx drizzle-kit migrate   # with drizzle.config.json / a config pointing at that DB
npm run build; npm run start -- -p 3100
$env:TEST_ORIGIN="http://localhost:3100"; node test.cjs
```

Requirements for E2E: running server, local Chrome/Chromium (auto-detected; or set `CHROME_PATH`),
and writable screenshot dir (`QA_SHOTS_DIR`, default is the QA temp folder when present, otherwise
the OS temp dir). Do not run against production data: the tests create throwaway accounts, guest
pilots, rooms and cut records.
