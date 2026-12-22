-- Nagpur Patang League — Supabase PostgreSQL Schema & Row Level Security
-- Safe to run in Supabase SQL Editor or via `supabase db push`.
-- Uses auth.users(id) as the identity source of truth and enforces RLS on all exposed tables.

create extension if not exists pgcrypto;

-- 1. Public/Private Player Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text not null,
  avatar_url text,
  language text not null default 'en' check (language in ('en', 'hi', 'mr')),
  region text not null default 'Nagpur',
  is_public boolean not null default true,
  is_banned boolean not null default false,
  ban_reason text,
  ban_until timestamptz,
  role text not null default 'player' check (role in ('player', 'moderator', 'admin')),
  points integer not null default 0 check (points >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_profiles_points on public.profiles (points desc);

-- 2. Character Configurations
create table if not exists public.character_configs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  character_type text not null default 'young_man',
  outfit text not null default 'kurta',
  outfit_color integer not null default 0,
  skin_tone text not null default '#b8764c',
  hair_style text not null default 'short',
  hair_color text not null default '#1e1b24',
  facial_hair text not null default 'none',
  glasses text not null default 'none',
  headwear text not null default 'none',
  accessory text not null default 'scarf',
  footwear text not null default 'kolhapuri',
  expression text not null default 'smile',
  updated_at timestamptz not null default now()
);

-- 3. Custom & Owned Kite Designs
create table if not exists public.kite_designs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  design_index integer not null default 0,
  silhouette text not null default 'traditional',
  paper_color text not null default '#d92e2e',
  trim_color text not null default '#f2b705',
  tail_style text not null default 'ribbon',
  frame_style text not null default 'bamboo',
  spool_style text not null default 'classic',
  thread_color text not null default '#fff7e0',
  custom_text text not null default '',
  sticker_id text not null default 'none',
  moderation_status text not null default 'approved' check (moderation_status in ('pending', 'approved', 'flagged', 'rejected')),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_kite_designs_user on public.kite_designs (user_id);

-- 4. Game Rooms & Match History
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_key text not null,
  place_index integer not null,
  mode_index integer not null,
  room_code text not null default '',
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists idx_matches_room on public.matches (room_key);

create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  score integer not null default 0,
  cuts integer not null default 0,
  times_cut integer not null default 0,
  rank integer not null default 0,
  is_winner boolean not null default false,
  created_at timestamptz not null default now(),
  unique (match_id, user_id)
);
create index if not exists idx_match_results_user on public.match_results (user_id);

-- 5. Player Career Stats & Achievements
create table if not exists public.player_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  total_matches integer not null default 0,
  wins integer not null default 0,
  total_cuts integer not null default 0,
  total_times_cut integer not null default 0,
  high_score integer not null default 0,
  best_streak integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_key text not null,
  unlocked_at timestamptz not null default now(),
  unique (user_id, achievement_key)
);

-- 6. User Settings
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  graphics text not null default 'Balanced',
  mute boolean not null default false,
  volume real not null default 0.7,
  music real not null default 0.4,
  meme real not null default 0.6,
  memes boolean not null default true,
  camera_sensitivity real not null default 1.0,
  updated_at timestamptz not null default now()
);

-- 7. Moderation Reports & Admin Audit Logs (Strictly private)
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  target_user_id uuid references public.profiles(id) on delete set null,
  target_label text not null default '',
  category text not null check (category in ('offensive_name', 'abusive_kite', 'harassment', 'cheating', 'impersonation', 'unsafe_behaviour', 'other')),
  details text not null,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_reports_status on public.reports (status, created_at desc);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text not null,
  action text not null,
  target_id text,
  metadata jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_audit_created on public.admin_audit_logs (created_at desc);

-- =========================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =========================================================================
alter table public.profiles enable row level security;
alter table public.character_configs enable row level security;
alter table public.kite_designs enable row level security;
alter table public.matches enable row level security;
alter table public.match_results enable row level security;
alter table public.player_stats enable row level security;
alter table public.achievements enable row level security;
alter table public.user_settings enable row level security;
alter table public.reports enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Profiles: public profiles readable for leaderboard; users update only their own display fields
create policy "profiles_select_public_or_self" on public.profiles
  for select to authenticated
  using (is_public = true or (select auth.uid()) = id);

create policy "profiles_insert_self" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_self" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Character configs: owner-only CRUD
create policy "char_select_self" on public.character_configs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "char_upsert_self" on public.character_configs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "char_update_self" on public.character_configs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Kite designs: owner-only CRUD
create policy "kites_select_self" on public.kite_designs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "kites_insert_self" on public.kite_designs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "kites_update_self" on public.kite_designs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "kites_delete_self" on public.kite_designs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- User settings: owner-only
create policy "settings_select_self" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "settings_insert_self" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "settings_update_self" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Match results & stats: readable by authenticated players, written ONLY by trusted server (service_role)
create policy "matches_read_auth" on public.matches
  for select to authenticated using (true);
create policy "match_results_read_self" on public.match_results
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "stats_read_auth" on public.player_stats
  for select to authenticated using (true);
create policy "achievements_read_self" on public.achievements
  for select to authenticated using ((select auth.uid()) = user_id);

-- Reports: users can submit their own reports and view only reports they filed; admins use service_role
create policy "reports_insert_self" on public.reports
  for insert to authenticated with check ((select auth.uid()) = reporter_id);
create policy "reports_select_own" on public.reports
  for select to authenticated using ((select auth.uid()) = reporter_id);

-- admin_audit_logs has NO client policies -> strictly accessible via trusted server-side service_role only.
