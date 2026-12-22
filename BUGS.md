# BUGS.md — Nagpur Patang League

Baseline audit date: 2026-12-22 (before fixes).
Resolution audit date: 2026-12-22 (after implementation + verification; evidence in `TEST_REPORT.md`).

> The baseline sections below are preserved as historical bug reports. Each entry now carries a
> **Status** line with the fix location and verification evidence. New defects found during QA are
> appended in the "Defects Found During Verification" section.

---

## Summary Table (current status)

| ID | Severity | Area | Status | Owner | Summary |
|---|---|---|---|---|---|
| BUG-A1 | **P0** | Combat (Client) | `FIXED / VERIFIED` | `@gameplay` | Pressing `X` / `K` / `Enter` once cut immediately with zero sustained sawing |
| BUG-A2 | **P0** | Combat (Server) | `FIXED / VERIFIED` | `@backend` | `/api/play` accepted single-frame `target` cut requests without sustained cutting time |
| BUG-A3 | **P1** | Combat (Rules) | `FIXED / VERIFIED` | `@gameplay` | Coarse `range()` sphere instead of exact 3D segment crossing |
| BUG-B1 | **P0** | Rendering (Threads) | `FIXED / VERIFIED` | `@world3d` | Threads were 1 px `THREE.Line`, nearly invisible against the sky |
| BUG-B2 | **P1** | Rendering (Threads) | `FIXED / VERIFIED` | `@world3d` | Low-contrast thread colour blended into fog/sky |
| BUG-B3 | **P1** | Rendering (Combat VFX) | `FIXED / VERIFIED` | `@world3d` | No thread contact glow/spark or cutting tint |
| BUG-C1 | **P1** | Controls / Movement | `FIXED / VERIFIED` | `@gameplay` | `KeyQ` overloaded in spectator mode; sticks had no deadzone; cut was tap-only |
| BUG-C2 | **P1** | Camera | `FIXED / VERIFIED` (collision push-in not separately automated) | `@world3d` | Hard-coded camera collision offsets and snapping; no duel framing |
| BUG-C3 | **P1** | Mobile / Touch | `FIXED / VERIFIED` (emulated touch; real device pending) | `@gameplay` | Touch CUT fired instant tap; portrait HUD crowded |
| BUG-C4 | **P1** | Auth / Accounts | `FIXED / VERIFIED` | `@backend` | No real account auth (`/api/auth` missing) |
| BUG-C5 | **P2** | Audio | `FIXED` (licensing unresolved) | `@gameplay` | Missing default audio assets could 404; no audio status indication |
| BUG-C6 | **P2** | Tests | `FIXED / VERIFIED` | `@qa` | `test.cjs` asserted the instant-cut bug and lacked auth/thread/mobile coverage |
| BUG-C7 | **P2** | Data model | `FIXED / VERIFIED` (write hooks pending) | `@backend` | Only a `pilots` table existed |
| BUG-C8 | **P1** | Camera | `FIXED / VERIFIED` | `@world3d` | *(QA-found)* Manual HUD `Cine` mode aimed at world origin and could stick |
| BUG-C9 | **P2** | Account UI | `FIXED / VERIFIED` | `@backend` | *(QA-found)* Sign-out left the account form in "Create account" mode |

---

## Detailed Bug Reports

### BUG-A1 (P0) — Single-frame `X` / `Cut` press cut rival immediately (Client)
- **Baseline file:** `src/app/engine.js` (old lines 828-848).
- **Root cause:** Any single tap invoked `sync(target)` or awarded `+100` locally; no pecha contact
  state, no hold progress, no tension/angle influence, no cancel on release/contact loss.
- **Status:** `FIXED / VERIFIED`.
- **Fix:** New client state machine in `src/app/combat.js` (`CUT_STATES`, `createCombatState`,
  `stepCombat`, `applyServerResult`, `getCutBadgeLabel`). `engine.js` drives it from held input and
  only cuts online after server approval (or locally for offline bots after a full hold). Contact
  requires exact 3D thread crossing (`checkThreadContact`) with tension >= 25 and crossing angle
  >= 10 deg. Releasing X or losing contact fails the attempt (`RELEASED`, `CONTACT_LOST`) and sends
  `cancel`. Switching targets restarts progress. Synchronisation accelerates from ~240 ms to ~140 ms
  while `CUTTING`. `session.jsx` shows a cut status widget (state badge, progress bar, reason text,
  warning) and the HUD button; the mobile CUT button holds `KeyX` while pressed.
- **Evidence:** Unit tests 6-11 in `tests/logic.test.mjs` (tap never cuts; hold fills progress then
  succeeds; online waits for server; contact loss/release; target switch; verdict handling). Desktop
  browser test: 8 rapid `x` taps -> score 0, `cutSuccesses 0`; hold-to-cut -> `CUTTING` observed,
  `KAI PO CHE` notice, `100 pts`. Mobile browser test: touch hold -> CUTTING -> 100 pts.

### BUG-A2 (P0) — Server approved instant single-frame cut requests (Exploit)
- **Baseline file:** `src/app/api/play/route.js`.
- **Root cause:** Single request with `target` only checked `range()`, cooldown and a movement delta;
  no sustained-duration session.
- **Status:** `FIXED / VERIFIED`.
- **Fix:** `evaluateCut` in `src/app/api/play/route.js`: legacy top-level `target` returns
  `rejected` / `instant-cut-blocked`; client `progress` is ignored; per-`(room, player)` cut
  sessions enforce `MIN_CUT_DURATION_MS = 900`, `CUT_SESSION_TTL_MS = 1800`, cooldown 2500 ms,
  relaunch block 4500 ms, victim immunity 5000 ms, anti-teleport > 22 m, shared
  `checkThreadContact()`. Contact loss, release, target switch, TTL lapse and `action: "start"` reset
  progress to 0. Approval awards +100 score/points once and sets victim `cut`. PostgreSQL path runs
  in a transaction with `pg_advisory_xact_lock(hashtext(room))` and `FOR UPDATE`; practice bot
  pressure cuts idle-in-range players after 7500 ms (warned at 1200 ms).
- **Evidence:** API tests 3-6 pass on in-memory and PostgreSQL storage: legacy claim blocked; early
  holds stay `cutting`; approval after ~1024-1048 ms; cooldown/relaunch rejections; contact break
  resets progress and a fresh 900 ms hold is required.

### BUG-A3 (P1) — Coarse `range()` hitbox instead of 3D segment crossing
- **Baseline file:** `src/app/rules.js`.
- **Status:** `FIXED / VERIFIED`.
- **Fix:** `segmentClosestPoints(a0,a1,b0,b1)` (exact clamped 3D closest points, angle between
  segments) and `checkThreadContact(a,b,config)` returning `{ contact, inRange, distance,
  kiteDistance, angleDeg, point, tA, tB, reason }`. Shared by client (`combat.js`) and server
  (`api/play/route.js`). `range()` remains as a coarse proximity helper only.
- **Evidence:** Unit tests 2-5 (intersection, skew/parallel/endpoints, accepted crossing, explicit
  `LOW_TENSION`/`TOO_FAR`/`PARALLEL`/`NEAR_HAND`/`NO_TARGET` reasons); API test 4.

### BUG-B1 (P0) — Player & opponent kite threads rendered as 1 px `THREE.Line`
- **Baseline file:** `src/app/engine.js` (old lines 254-267).
- **Status:** `FIXED / VERIFIED`.
- **Fix:** `createThreadVisual()` in `src/app/models.js` renders each thread as a dynamic,
  camera-facing double-sided billboard **ribbon mesh** (with segment quads, renderOrder 1) plus a
  thin companion line; used for self and every rival. `engine.js` updates each visual every frame
  (sag, tension, contact/cutting glow, snap).
- **Evidence:** Desktop/mobile snapshot `threads[]`: self visible, span 28.72 m; bot0 visible, span
  30.55 m; ribbon opacity > 0.3. Screenshots 06-15 (desktop duel shows ivory self thread and red
  rival thread crossing; mobile cutting shows both glowing).

### BUG-B2 (P1) — Low-contrast thread palette against Nagpur sky & fog
- **Baseline file:** `src/app/engine.js`, `src/app/district.js`.
- **Status:** `FIXED / VERIFIED`.
- **Fix:** High-contrast manjha palette (`THREAD_COLORS` in `models.js`): player ivory `#fff7e0`,
  rivals red/orange `#ff5a36` (distinct rival colours), ribbon opacity 0.5-0.8 with pulse. Verified
  by snapshot colour values and screenshots.

### BUG-B3 (P1) — Missing visual contact & cutting feedback on threads
- **Baseline file:** `src/app/engine.js` (old lines 269-321).
- **Status:** `FIXED / VERIFIED`.
- **Fix:** Ribbon colour/opacity states follow the combat state: contact pulse, cutting amber/orange
  tint, `cutSuccess` snap colour/tilt animation; contact point drives a spark/highlight and duel
  camera framing; rival kite tilts/snaps on cut. Verified visually in screenshots 07, 08, 15, 16
  (contact/cutting glow and spark) and by the combat state snapshot.

### BUG-C1 (P1) — Controls & input polish
- **Baseline files:** `src/app/engine.js`, `src/app/session.jsx`.
- **Status:** `FIXED / VERIFIED`.
- **Findings / fixes:**
  - Sticks had zero radial deadzone -> `DEADZONE = 0.14` in `session.jsx` with an `onChange`
    callback so drags that stay inside the deadzone do not emit drift.
  - Input record is ref-backed (`getInput()`), and pointer release/cancel clears state.
  - Cut inputs now hold (`held("KeyX") || held("KeyK") || held("Enter")`) and feed `stepCombat`
    instead of single-shot `once` cuts.
  - Spectator/exploration descent uses `droneVert: held("Space") - held("KeyQ")` independently of
    the rooftop `reel` axis; HUD shows `Q` as "Down" in drone mode.

### BUG-C2 (P1) — Camera framing & collision limits
- **Baseline file:** `src/app/engine.js` (old lines 854-896).
- **Status:** `FIXED / VERIFIED` (mode switching, persistence, cinematic recovery automated;
  obstacle push-in not separately unit-tested).
- **Fix:** New `src/app/camera.js` controller with 5 modes (`third`, `freecam`, `kite`, `combat`,
  `cinematic`), damped follow (safe dt clamp), dynamic duel framing toward the crossing point,
  ray/probe collision push-in against roof geometry, trauma shake, and timed cinematic override
  (`triggerCinematic` / `clearCinematic` / auto-expiry). HUD camera buttons + `C` cycle. Manual
  `Cine` orbits the player's kite (see BUG-C8).
- **Evidence:** Desktop test asserts all 5 modes, `c` cycle, manual Cine persistence after 900 ms,
  and automatic return to `third` after a cut cinematic.

### BUG-C3 (P1) — Mobile touch CUT & portrait HUD crowding
- **Baseline files:** `src/app/session.jsx`, `src/app/flight.css`.
- **Status:** `FIXED / VERIFIED` on emulated 390x844 touch; real-device/landscape pending
  (`TASK_BOARD` T-20).
- **Fix:** `button.cut` adds `KeyX` on `pointerdown` / `pointercancel` / `lostpointercapture` and
  removes on `pointerup`, showing hold progress and a "ready" glow; sticks use the 0.14 deadzone;
  cut status widget shows state/progress. `flight.css` has portrait media queries for HUD, sticks
  and action buttons.
- **Evidence:** Mobile test: CUT button 59x59 px fully on-screen at (319,713); two sticks; real CDP
  touch hold produced `CUTTING` (max progress 0.209) and `100 pts`. Screenshots 14-16 show the
  layout. Minor cosmetic crowding remains (see `TEST_REPORT.md` section 7).

### BUG-C4 (P1) — Missing real Authentication API
- **Baseline:** `src/app/api/auth/route.js` did not exist.
- **Status:** `FIXED / VERIFIED` (email recovery and account↔pilot linkage remain out of scope).
- **Fix:** `src/app/api/auth/route.js` with `me`, `signup`, `login`, `logout`, `updateProfile`;
  scrypt hashing, `timingSafeEqual`, SHA-256 hashed session tokens in HttpOnly SameSite=Lax cookies,
  validation, rate limits, memory + PostgreSQL storage. Account panel (panel 8) added in
  `src/app/page.jsx`; header shows `@username • LV. n`.
- **Evidence:** API test 2 (both storage modes) + desktop browser account flow (signup, sign-out,
  duplicate signup error, wrong password error, login, profile update 401/200).

### BUG-C5 (P2) — Audio default assets & feedback
- **Baseline file:** `src/app/sound.jsx`.
- **Status:** `FIXED` for missing-asset behaviour; licensing risk remains and is flagged as a
  public-launch blocker in `RELEASE_CHECKLIST.md`.
- **Resolution:** `public/audio/` now contains `makar-sankranti.mp3` and 12 clips in
  `public/audio/memes/` (matching `DEFAULT_MEME_PATHS`); browser runs show zero first-party network
  or console errors. Content rights are unverified (explicit lyrics in `punjabi-gaali*.mp3`) and
  `memes: true` is still the default in `page.jsx`.

### BUG-C6 (P2) — `test.cjs` baseline test coverage gap
- **Baseline file:** `test.cjs` (old 66-line script asserting the instant-cut bug).
- **Status:** `FIXED / VERIFIED`.
- **Fix:** `test.cjs` rewritten: 6 API tests (health, auth lifecycle, presence/room isolation/legacy
  cut block, no-contact + validation, sustained hold + cooldown + relaunch, contact-break reset) and
  2 browser tests (desktop account/tap-spam/hold-cut/cameras/pause/exit; mobile 390x844 touch-hold
  CUT). Deterministic unit tests live in `tests/logic.test.mjs` (14 tests). npm scripts `test`,
  `test:logic`, `test:e2e` added.

### BUG-C7 (P2) — Minimal DB schema
- **Baseline file:** `src/db/schema.ts` (single `pilots` table).
- **Status:** `FIXED / VERIFIED`; match history write hooks NOT IMPLEMENTED.
- **Fix:** Additive schema with `pilots` (preserved), `users`, `sessions`, `matches`,
  `match_results`, `player_stats`; migration generated (`drizzle/0000_init_npl.sql`) and applied
  via `drizzle-kit migrate` on PostgreSQL 17.2 during QA (6 tables, 20 indexes). `users` and
  `sessions` are written by `/api/auth`; `pilots` by `/api/play`. `matches`, `match_results` and
  `player_stats` remain empty (tracked as `TASK_BOARD` T-17).

---

## Defects Found During Verification (new)

### BUG-C8 (P1) — Manual HUD "Cine" camera aimed at the world origin and could stick
- **Severity:** P1 (core camera feature).
- **Found by:** Desktop browser test / code review of `camera.js` while validating the 5-mode set.
- **Root cause:** `setMode("cinematic")` switched `mode` to cinematic with no active cinematic target
  (`cinematicTarget` defaulted to the origin at `(0,0,0)`), so manually picking "Cine" framed the
  ground near the origin and never returned to a normal view.
- **Fix:** `src/app/camera.js`: added a `manualCinematic` flag and `manualCineOffset`.
  `setMode("cinematic")` from another mode sets `manualCinematic = true` and clears the timer;
  `update()` then performs a slow orbit (`time * 0.22`) around the player's kite (`k`). Selecting
  any other mode, `clearCinematic()`, or a timed `triggerCinematic()` clears the flag.
- **Status:** `FIXED / VERIFIED` — desktop test asserts Cine stays `cinematic` after 900 ms and
  screenshot `11-camera-cine.png` shows the player kite framed by the orbit.

### BUG-C9 (P2) — Sign-out left the account form stuck in "Create account" mode
- **Severity:** P2 (account UX).
- **Found by:** Browser exploration (`explore-ui.cjs`) — after sign-out the submit button still read
  "Create account", so a returning user could not log in with just username + password without
  toggling.
- **Fix:** `src/app/page.jsx` `signOut()` now resets `authMode` to `"login"` and clears
  `authPass` after a successful logout.
- **Status:** `FIXED / VERIFIED` — desktop test waits for the submit button to read "Sign in",
  confirms the header handle is cleared, then logs back in.

### QA harness defects fixed (not product bugs)
- Desktop test raced the transient 2.4 s `KAI PO CHE` notice and the next-tick React HUD publish ->
  now asserts the notice from polled snapshots and waits for `100 pts` in the DOM.
- Production run raced first-hit `/_next/image` avatar optimization -> now waits for
  `img.complete && naturalWidth > 0`.
- Repeated runs exhausted the real signup rate limit (15/15 min/IP) -> each simulated client and
  browser context now uses its own synthetic `X-Forwarded-For`.
- Bot relaunch counter counted polls -> now counts relaunch transitions.
