# SCALING_PLAN.md — Phased Architecture Toward 1M Concurrent Players

> **Honest Status:** `UNVERIFIED FUTURE CAPACITY OBJECTIVE`. Neither a single Next.js instance nor Supabase alone can handle 1,000,000 simultaneous WebSocket/HTTP game connections. Below is the realistic phased path and cost model.

## Phase 1: MVP / Local & Beta (0 – 1,000 CCU) — ₹0 to ~$25/month
- **Current Architecture**: Next.js App Router + `/api/play` (240 ms HTTP polling) + `/api/auth` + Supabase Free/Pro PostgreSQL.
- **Bottleneck**: Single Node process memory (`cutSessions`, `rateLimits`) and HTTP polling overhead.

## Phase 2: Regional Scale (1,000 – 50,000 CCU) — ~$150 – $800/month
- Move real-time kite/player simulation off Next.js HTTP routes onto **dedicated WebSocket game servers** (Node/uWebSockets or Go/Colyseus) running 20 Hz server ticks with binary delta snapshots.
- Add **Redis** for ephemeral room state, matchmaking queues, presence, and distributed rate limiting.
- Keep **Supabase Auth + PostgreSQL (Supavisor transaction pooling)** strictly for login, profiles, inventory, and end-of-match persistence.

## Phase 3: Global / National Scale (50,000 – 1,000,000 CCU) — Dedicated Fleet
- Regional Kubernetes / Nomad game-server fleets (e.g., Mumbai `ap-south-1`, Hyderabad `ap-south-2`) behind Anycast/Geo-DNS + Agones-style match allocator.
- Partitioned PostgreSQL / read replicas for leaderboards and match history; CDN (Cloudflare) for all static 3D/audio assets.
- Load testing baseline script: `tests/load.k6.js` (for staging tests only — never run 1M-user load tests on a laptop).
