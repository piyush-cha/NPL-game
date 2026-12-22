# DATABASE.md — Nagpur Patang League

## 1. Dual-Compatible Database Design
1. **Drizzle ORM + PostgreSQL (`src/db/schema.ts`)**:
   - Tables: `pilots`, `users`, `sessions`, `matches`, `match_results`, `player_stats`.
   - Initial migration: `drizzle/0000_init_npl.sql`.
   - Fallback: When `DATABASE_URL` is absent or unreachable, `/api/play` and `/api/auth` fall back cleanly to process memory (`storage: "memory"`) for local/LAN development.
2. **Supabase PostgreSQL + RLS (`supabase/migrations/0001_nagpur_patang_league.sql`)**:
   - Tables: `profiles`, `character_configs`, `kite_designs`, `matches`, `match_results`, `player_stats`, `achievements`, `user_settings`, `reports`, `admin_audit_logs`.
   - All exposed tables in `public` have `ENABLE ROW LEVEL SECURITY` with explicit `TO authenticated` and `(select auth.uid()) = user_id` ownership policies.
   - `admin_audit_logs` has zero client policies and is accessible only through the server-side `service_role` client.

## 2. Backup & Recovery Strategy
- **Supabase Managed**: Enable daily automated backups + Point-in-Time Recovery (PITR) on Pro plans before public launch.
- **Self-Hosted PostgreSQL**: Schedule `pg_dump --format=custom` nightly to encrypted off-box object storage, with monthly restore drills.
- **High-Frequency Simulation Isolation**: Physics ticks and kite positions are never written per-frame to PostgreSQL; only match outcomes, profile changes, and moderation records persist.
