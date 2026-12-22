# SECURITY.md — Nagpur Patang League

## Implemented Controls (`VERIFIED` in code & tests)
- **Password Hashing**: Salted `scryptSync` (16-byte random salt, 64-byte derived key) + `timingSafeEqual` in `src/app/api/auth/route.js`.
- **Session Tokens**: 32-byte random tokens stored only as SHA-256 hashes server-side; raw tokens delivered in `HttpOnly`, `SameSite=Lax` cookies (`Secure` when HTTPS).
- **Server-Authoritative Combat**: Client-claimed `progress` or instant `target` cuts are rejected in `src/app/api/play/route.js`. Server enforces `MIN_CUT_DURATION_MS = 900`, `checkThreadContact()`, anti-teleport (`<= 22m`), cooldowns, and transactional score updates.
- **UGC Moderation**: `moderateText()` in `src/app/catalog.js` runs on both client and server (`api/play`, `api/auth`, `api/report`) to block profanity, hate speech, threats, and PII (phone/email) on kite text and reports.
- **Admin Isolation**: `/api/admin` verifies session identity against `ADMIN_EMAILS` env allowlist on the server; returns `403` to normal/anonymous users.
- **Key Hygiene**: `SUPABASE_SERVICE_ROLE_KEY` and `DATABASE_URL` are server-only; `.env.example` contains no real secrets.

## Remaining Pre-Public-Launch Hardening (`PARTIAL` / `BLOCKED`)
- Deploy behind a trusted reverse proxy that overwrites `X-Forwarded-For` so rate-limit IP buckets cannot be spoofed.
- Move rate-limit & cut-session maps from `globalThis` to Redis for multi-instance deployments.
- Complete CAPTCHA / bot protection on public signup/report forms before open internet launch.
