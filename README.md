# NPL-game — Nagpur Patang League

A 3D browser-based Indian kite-flying and kite-fighting game inspired by **Makar Sankranti** on the rooftops of **Nagpur, Maharashtra** (starting at **Manewada Chowk**), built with **Next.js**, **React**, **Three.js**, **Drizzle ORM**, and **Supabase PostgreSQL**.

---

## Screenshots

### Main Menu
![Nagpur Patang League Main Menu](docs/screenshots/menu.png)

### Character & Kite Studio
![Character and Kite Studio](docs/screenshots/studio.png)

### Live 3D Rooftop Kite Battle
![3D Kite Battle on Manewada Chowk Rooftops](docs/screenshots/gameplay.png)

---

## Features

- **3D Nagpur Rooftop World**: Built around Manewada Chowk (`21.1055781, 79.1033374`) OpenStreetMap footprints with residential rooftops, water tanks, solar panels, marigold garlands, street traffic, and distant Nagpur landmarks & Metro viaduct.
- **Physics & Thread-Crossing Combat**: Fixed-timestep kite aerodynamics (wind gusts, lift, drag, tension, sag, banking) and a server-authoritative cutting state machine (`IDLE → SEARCHING → THREAD_CONTACT → CUTTING → CUT_SUCCESS / CUT_FAILED`) requiring real 3D thread crossing and sustained hold (`X` / `CUT`).
- **12+ Character & 24+ Kite Studio**: Interactive 360° 3D preview with Indian character models, outfits, hairstyles, headwear, kite silhouettes, frames, spools, and Hindi/Marathi/English Devanagari kite text with moderation filtering.
- **Multiplayer & Authoritative Match Clock**: Public and private room codes, server-synchronized match countdowns, real-time rival kites and threads, and persistent leaderboards.
- **5 Camera Modes**: Third-person (`3P`), Free-look (`Free`), Kite-follow (`Kite`), Combat duel framing (`Duel`), and Cinematic (`Cine`).
- **Mobile & Desktop Controls**:
  - **Desktop**: `WASD` move, `Shift` run, `Space` jump, `Drag` look, `Arrows` steer kite, `Q`/`R` or `Wheel` reel/release, `Hold X` cut, `C` camera, `E` interact, `F` wave, `Esc` pause.
  - **Touch / Mobile**: Virtual `WALK` & `STEER` sticks, multi-touch camera drag, `Reel`/`Let out`, `CUT` hold button, and landscape mode guidance.

---

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   Copy `.env.example` to `.env.local` and add your Supabase PostgreSQL `DATABASE_URL` (use `\$` to escape any `$` in your password for Next.js).

3. **Run development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Production build**
   ```bash
   npm run build
   npm run start
   ```
