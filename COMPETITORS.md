# COMPETITORS.md — Product & UX Benchmarking

> Research basis: Public store descriptions, official websites, and Three.js multiplayer kite UX patterns reviewed during QA baseline. All recommendations are legally clean (mechanics/UX inspiration only — zero copied assets, names, or audio).

---

## Competitors Compared

1. **Pipa Combate (3D / 4)** — Global mobile benchmark inspired by Brazilian *pipa* & *Basant* kite duels.
2. **Kite Fights: Cut. Win. Rise.** — Web + Android *patang bazi* game focused on *pecha* duels, progression, and Kite ID rooms.
3. **Patang Fight: Sky String / Patang – Kite Flying Battle** — Indian festival rooftop kite game with deep skin/manjha customization.
4. **Browser 3D Multiplayer Kite Games (Three.js patterns)** — WebGL kite simulators emphasizing spatial depth, `Line2`/mesh threads, and low-latency state sync.
5. **Production Multiplayer Web UX** — Standard patterns for lobby isolation, server authority, guest-to-account upgrade, reconnect grace, and mobile landscape touch controls.

---

## Comparison Matrix

| Dimension | Pipa Combate | Kite Fights: Cut. Win. Rise. | Patang Fight: Sky String | Browser 3D Three.js Patterns | Nagpur Patang League (Baseline) |
|---|---|---|---|---|---|
| **Core Gameplay** | 3D rooftop/sky duels, catch cut kites for bonus | *Pecha* string cutting, story ladder, festival events | Tiered rooftop boss fights, endless sky, challenges | Immediate sky entry, low-friction browser loop | Rooftop movement + kite duel in Manewada Chowk, 7 modes |
| **Kite Physics** | Altitude-dependent wind, tension slack vs stall, dive momentum | Turning stability, speed, weight trade-offs | Arcade responsive steering with stat boosts | Pseudo-aerodynamic velocity damping + wind drift | Spring-damper aim target, wind gusts, reel length 10–68 m |
| **Kite Combat** | **Patch (*Enroscada*)** lock state; rapid pull/tap saws rival line | ***Pecha*** angle + tension advantage determines winner | Pull/release tension bar + manjha power | 3D segment closest-point crossing (`Line3`) + friction timer | **BUG A:** Instant single-frame `X` cut, coarse `range()` sphere |
| **Controls** | 1P/3P touch swipe (up=release, down=pull), drag steer, action button | Directional steering + tension/pull/dheel controls | Virtual stick + pull/cut buttons | Pointer/drag look + WASD/arrows + dedicated reel & cut hold | WASD walk + Arrows steer + Q/R reel + C cam + X cut; mobile sticks lack deadzone |
| **Camera** | 1P immersive spool view + 3P chase with smooth lag | Dynamic framing of both kites during *pecha* | Elevated rooftop / chase camera | Hybrid pilot-terrace + lerp chase; keep rival & horizon visible | 3 modes (3P/1P/Wide); needs smoother framing & collision fix |
| **Thread Visibility** | Distinct high-contrast strings + tension tautness cues | Clear crossed-line highlight during *pecha* | Stylized glowing/colored manjha trails | `Line2` / mesh ribbon so WebGL never drops to 1px | **BUG B:** 1px `THREE.Line` `#dedad0` blends into hazy sky |
| **Multiplayer** | Real-time global rooms, private rooms, invites | Online PvP + private rooms via Kite ID | 1v1 PvP + offline AI tiers | Authoritative server tick, client prediction, interpolation | HTTP polling (~240ms) + room codes + bots; no auth API yet |
| **Progression** | Weekly/annual leaderboards, kite catching points | Local→World Champion story, Basant ladder | XP, daily/weekly challenges, boss tiers | Lightweight guest session → persistent account | Points (+100/cut), levels (500 pts), global top-25 board |
| **Customization** | International kite shapes, line types, decorative tails | 100+ kites, ~20 manjha types with stat impact | Indian patang skins (*Tukkal, Guddi*), trails | Procedural `CanvasTexture` skins (fast download) | 2 flyers, hair/scarf, 5 kurtas, 4 procedural patangs + custom RGB |
| **Feedback / Juice** | Line vibration/snap, drifting cut kite chase, crowd ambiance | Clear *pecha* state, cut sound cue, victory banner | Hit sparks, combo audio, particle bursts | Camera trauma shake, hit-stop, contact spark, FOV pulse | Slow-mo snap, screen shake, FOV pulse, speech/synth cues |
| **Reliability** | Native app store distribution | Cross-platform Web + Android | Offline AI fallback when disconnected | Graceful fallback on WebGL/audio/network loss | In-memory DB fallback, dynamic DPR scaling; needs anti-exploit auth |

---

## Concrete, Legally Clean Recommendations for Nagpur Patang League

### High-Impact (Implement in Current Sprint)
1. **Replace Instant Cut with Authentic *Pecha* Combat (Bug A)**
   - When 3D kite thread segments cross (not just kite-to-kite proximity), enter a visible **CONTACT / PECHA** state.
   - Holding `X` (or touch CUT button) **saws/pulls** over time, filling a progress bar influenced by tension and proximity. Releasing or drifting away decays progress; server tracks `cutStart` elapsed time and rejects instant single-frame cut exploits.
2. **Make Manjha Threads Unmistakably Readable (Bug B)**
   - Replace 1px `THREE.Line` with thick volumetric/ribbon meshes that stay visible at 20–60m against bright Nagpur winter haze.
   - Differentiate player vs rival manjha colors clearly and add a glowing **contact spark/node** where strings cross during *pecha*, shifting color from amber → crimson as cut progress nears 100%.
3. **Depth Perception & Camera Framing**
   - Keep camera transitions damped (`exp(-dt * k)`), fix obstacle height snapping, and subtly widen FOV or bias framing during active *pecha* so players can see both kites and their crossed strings at once.
4. **Mobile Landscape Touch Ergonomics**
   - Add small radial deadzones to `WALK` and `STEER` sticks.
   - Turn the touch `CUT` button into a **press-and-hold** button with a visible circular/fill progress ring.
5. **Account-Safe Multiplayer UX**
   - Support guest play with zero friction, plus optional real signup/login (`/api/auth`) with hashed passwords (`scryptSync`) and HttpOnly session tokens so players don't lose progress when cookies clear.

### Post-MVP Opportunities (P3/P4)
6. **Catching Cut Kites (*Patang Lootna*)** — After a rival kite snaps and drifts down, let players steer near or walk underneath to catch it for `+50` bonus points.
7. **Tactical *Dheel* (Release) vs *Kheench* (Pull) Tension Meta** — Differentiate manjha feel (cotton vs coated) and kite stats (speed, lift, stability, cut rate) strictly through fair gameplay earnable points (₹0 pay-to-win).
8. **True Real-Time Transport** — Upgrade HTTP 240ms polling to WebSocket/SSE room fan-out when moving beyond local/single-node hosting.
9. **Local Audio Identity** — Ship original, royalty-free Nagpur festival ambiance (distant terrace cheers, bamboo rattle, crisp thread snap, dhol stinger) with zero copyrighted meme dependencies.
