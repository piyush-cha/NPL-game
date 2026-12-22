# RELEASE_CHECKLIST.md — Nagpur Patang League

Last updated: 2026-12-22 (Final Pre-Deployment QA & Audit)
Status legend: `VERIFIED` · `PARTIAL` · `BLOCKED` · `NOT IMPLEMENTED` · `FAILED`

## 1. Automated Quality Gates
- [x] `npm run lint` — **VERIFIED** (0 errors, 0 warnings)
- [x] `npm run typecheck` — **VERIFIED** (`tsc --noEmit` exit 0)
- [x] `npm run test:logic` — **VERIFIED** (14/14 unit tests pass, incl. 53 Nagpur localities validation)
- [x] `npm run build` — **VERIFIED** (Next.js 16.4.6 Turbopack build succeeded, 11 routes)
- [x] `npm audit --omit=dev` — **VERIFIED** (0 vulnerabilities)

## 2. Live Runtime & Security Checks
- [x] Live routes (`/`, `/legal`, `/admin`, `/icon.svg`, `/festival.jpg`, `/manewada.json`, `/audio/makar-sankranti.mp3`) — **VERIFIED** (HTTP 200)
- [x] Admin route gate (`GET /api/admin` unauthenticated) — **VERIFIED** (HTTP 403)
- [x] Fail-closed database guard (`/api/health` & `/api/play`) — **VERIFIED** (returns 503 when PostgreSQL is unreachable; never fakes persistence)
- [x] Unused file cleanup (`src/app/tiles.jsx` removed, `.gitignore` created) — **VERIFIED**

## 3. Release Blockers (MUST Resolve Before Git Push / Production Deployment)
- [ ] **BLOCKED — Secret Rotation & `.env.example` Hygiene**: Real Supabase URL, anon/service-role keys, and database password were present in `.env.example`. **Rotate these credentials in Supabase Dashboard**, replace `.env.example` with placeholders only, and keep real values strictly inside `.env.local` (now ignored by `.gitignore`).
- [ ] **BLOCKED — Live PostgreSQL Connectivity**: `/api/health` currently reports `503` (`storage: "unavailable"` — `PostgreSQL is configured but not reachable`). Verify network access / Supabase connection pooling URL and run migrations before declaring live DB persistence verified.
- [ ] **BLOCKED — Git Repository & Remote Not Configured**: `D:\Downloads\nagpur-patang-league-development` is not yet a Git repository (no `.git`, no GitHub remote). Initialize/connect the intended GitHub remote only after clearing secrets from `.env.example`.
- [ ] **BLOCKED — Audio Redistribution Rights**: Verify or replace rights for `public/audio/makar-sankranti.mp3` and `public/audio/memes/*` before public commercial release.
- [ ] **BLOCKED — Legal Review**: Fill `[CONFIGURE_BEFORE_LAUNCH: ...]` contact/grievance fields in `src/app/legal/page.jsx` and complete Indian legal review of DPDP 2023/2025 & Online Gaming Act 2025 notices.
- [ ] **PARTIAL — Real-Device Mobile & GPU Profiling**: Headless browser verification passed in earlier passes, but real physical Android/iOS landscape devices and hardware-GPU FPS measurements remain pending.

## 4. Deployment Verdict
**NOT READY FOR PRODUCTION PUSH / DEPLOYMENT** until the 3 critical blockers above (`.env.example` secret rotation, live PostgreSQL connectivity, and Git remote setup) are resolved.
