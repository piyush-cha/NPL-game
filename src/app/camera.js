import * as T from "three";

const V3 = T.Vector3;
const clamp = T.MathUtils.clamp;

export const CAMERA_MODES = ["third", "freecam", "kite", "combat", "cinematic"];

export const CAMERA_MODE_LABELS = {
  third: "Third-Person",
  freecam: "Free-Look",
  kite: "Kite-Follow",
  combat: "Combat",
  cinematic: "Cinematic",
};

// Cycle order for pressing C (excludes cinematic which triggers on cuts/victory)
const CYCLE_MODES = ["third", "freecam", "kite", "combat"];

/**
 * Modular camera controller supporting 5 modes:
 *  - third: over-the-shoulder rooftop view tracking player & kite
 *  - freecam: orbitable free-look around the player terrace
 *  - kite: elevated view following the player's patang in the sky
 *  - combat: dynamic framing of both kites & thread crossing point
 *  - cinematic: smooth dramatic framing for cuts, victory, or defeat
 */
export function createCameraController(camera, options = {}) {
  const baseFov = options.baseFov ?? 62;
  let mode = options.initialMode || "third";
  if (!CAMERA_MODES.includes(mode)) mode = "third";
  let prevMode = mode;

  let yaw = 0;
  let pitch = 0;
  let zoomOffset = 0;
  let trauma = 0;
  let initialized = false;

  // Cinematic override state
  let cinematicUntil = 0;
  let cinematicReason = "";
  let manualCinematic = false; // user picked "Cine" from the HUD (persistent orbit)
  const cinematicTarget = new V3();
  const cinematicOffset = new V3(2.8, 1.4, 7.6);
  const manualCineOffset = new V3(8.5, 3.6, 15.5);

  // Scratch vectors (zero per-frame allocations)
  const desiredPos = new V3();
  const desiredLook = new V3();
  const currentLook = new V3();
  const anchor = new V3();
  const probe = new V3();
  const mid = new V3();
  const toRival = new V3();

  function getMode() {
    return mode;
  }

  function setMode(nextMode) {
    if (typeof nextMode === "number") {
      nextMode = CYCLE_MODES[((nextMode % CYCLE_MODES.length) + CYCLE_MODES.length) % CYCLE_MODES.length];
    }
    if (!CAMERA_MODES.includes(nextMode)) return mode;
    if (nextMode !== "cinematic") {
      prevMode = nextMode;
      cinematicUntil = 0;
      manualCinematic = false;
    } else if (mode !== "cinematic") {
      // Manually selected showcase mode: orbit the player's kite until changed.
      manualCinematic = true;
      cinematicUntil = 0;
    }
    mode = nextMode;
    pitch = clamp(pitch, -0.7, 0.9);
    if (mode === "third" || mode === "combat") {
      zoomOffset *= 0.4;
    }
    return mode;
  }

  function cycleMode() {
    const base = mode === "cinematic" ? prevMode : mode;
    const idx = CYCLE_MODES.indexOf(base);
    return setMode(CYCLE_MODES[(idx + 1) % CYCLE_MODES.length]);
  }

  function addInput({ dx = 0, dy = 0, wheel = 0 } = {}) {
    yaw -= dx * 0.005;
    const pitchMin = mode === "freecam" ? -1.1 : -0.78;
    const pitchMax = mode === "freecam" ? 1.25 : 1.02;
    pitch = clamp(pitch - dy * 0.004, pitchMin, pitchMax);
    if (wheel) {
      zoomOffset = clamp(zoomOffset + wheel * 0.008, -1.8, 6.5);
    }
  }

  function addTrauma(amount = 0.3) {
    trauma = clamp(trauma + amount, 0, 1);
  }

  function triggerCinematic({
    target = null,
    duration = 1.4,
    reason = "cut",
    offset = null,
    now = 0,
  } = {}) {
    if (mode !== "cinematic") prevMode = mode;
    mode = "cinematic";
    manualCinematic = false;
    cinematicUntil = now + duration;
    cinematicReason = reason;
    if (target) cinematicTarget.copy(target);
    if (offset) cinematicOffset.copy(offset);
    else if (reason === "victory") cinematicOffset.set(5.5, 2.8, 9.5);
    else if (reason === "cut") cinematicOffset.set(2.4, 1.1, 6.8);
    else cinematicOffset.set(3.2, 1.6, 8.2);
  }

  function clearCinematic() {
    if (mode === "cinematic") {
      mode = prevMode || "third";
      cinematicUntil = 0;
      manualCinematic = false;
    }
  }

  function resolveRooftopCollision(anchorPos, targetPos, roof) {
    if (!roof) return false;
    const [cx, cy, cz, cw, cd] = roof;
    const maxX = cx + cw * 0.5;
    const minX = cx - cw * 0.5;
    const maxZ = cz + cd * 0.5;
    const minZ = cz - cd * 0.5;

    const isBlocked = (x, y, z) => {
      if (y > cy + 3.45) return false;
      // Stairwell cabin footprint
      if (x > maxX - 3.45 && x < maxX + 0.15 && z > maxZ - 2.75 && z < maxZ + 0.15) {
        return true;
      }
      // Sintex water tank footprint
      if (Math.hypot(x - (minX + 1.4), z - (minZ + 1.4)) < 1.15 && y < cy + 2.4) {
        return true;
      }
      return false;
    };

    // Keep camera safely above the roof slab floor
    let collided = false;
    if (targetPos.y < cy + 0.55) {
      targetPos.y = cy + 0.55;
      collided = true;
    }

    // Ray-march 6 steps from player anchor toward desired camera pos
    for (let i = 1; i <= 6; i++) {
      const f = i / 6;
      probe.lerpVectors(anchorPos, targetPos, f);
      if (isBlocked(probe.x, probe.y, probe.z)) {
        // Prefer lifting above the obstacle smoothly, otherwise push closer
        const safeF = Math.max(0.28, (i - 1) / 6);
        targetPos.lerpVectors(anchorPos, targetPos, safeF);
        targetPos.y = Math.max(targetPos.y, cy + 3.7);
        collided = true;
        break;
      }
    }
    return collided;
  }

  function reset(snapPos, snapTarget) {
    if (snapPos) camera.position.copy(snapPos);
    if (snapTarget) currentLook.copy(snapTarget);
    initialized = true;
  }

  function update(dt, ctx) {
    const safeDt = Math.min(0.05, Math.max(0.0001, dt || 0.016));
    const time = ctx.time ?? 0;
    const p = ctx.playerPos;
    const k = ctx.kitePos;
    const rival = ctx.rivalKitePos || null;
    const contact = ctx.contactPoint || null;
    const roof = ctx.roof || null;
    const side = ctx.side ?? 0;
    const elev = ctx.elev ?? 0.5;
    const reel = ctx.reel ?? 0;
    const ready = !!ctx.ready;
    const spectator = !!ctx.spectator;
    const focusOverride = ctx.focusKitePos || null;

    // Auto-exit cinematic once its timer expires
    if (mode === "cinematic" && cinematicUntil > 0 && time >= cinematicUntil && !focusOverride) {
      clearCinematic();
    }

    const activeMode = focusOverride ? "cinematic" : mode;
    const angle = yaw - side * 0.81;
    let blocked = false;
    let targetFov = baseFov;

    if (spectator) {
      const zoom = 4.65;
      desiredPos.set(
        p.x + Math.sin(angle) * zoom,
        p.y,
        p.z + Math.cos(angle) * zoom,
      );
      const a = pitch - 0.32;
      desiredLook
        .set(-Math.sin(angle) * Math.cos(a), Math.sin(a), -Math.cos(angle) * Math.cos(a))
        .multiplyScalar(24)
        .add(desiredPos);
      targetFov = baseFov + 2;
    } else if (activeMode === "cinematic") {
      const manualCine = manualCinematic && !focusOverride;
      const target = focusOverride || (manualCine ? k : cinematicTarget);
      const orbit = manualCine
        ? time * 0.22
        : cinematicReason === "victory"
          ? Math.sin(time * 0.55) * 0.6
          : 0;
      const off = manualCine ? manualCineOffset : cinematicOffset;
      desiredPos.set(
        target.x + off.x * Math.cos(orbit) - off.z * Math.sin(orbit),
        target.y + off.y,
        target.z + off.x * Math.sin(orbit) + off.z * Math.cos(orbit),
      );
      desiredLook.copy(target);
      targetFov = baseFov - 6;
    } else if (activeMode === "freecam") {
      const zoom = clamp(7.2 + zoomOffset, 3.2, 16);
      const elevAngle = clamp(0.28 - pitch * 0.65, 0.08, 1.15);
      desiredPos.set(
        p.x + Math.sin(yaw) * Math.cos(elevAngle) * zoom,
        p.y + 1.55 + Math.sin(elevAngle) * zoom,
        p.z + Math.cos(yaw) * Math.cos(elevAngle) * zoom,
      );
      desiredLook.set(p.x, p.y + 1.6, p.z);
      anchor.set(p.x, p.y + 1.6, p.z);
      blocked = resolveRooftopCollision(anchor, desiredPos, roof);
      targetFov = baseFov + 4;
    } else if (activeMode === "kite") {
      // Smooth chase view behind & slightly below the player's own kite
      mid.subVectors(k, p);
      if (mid.lengthSq() < 0.01) mid.set(0, 1, -1);
      mid.normalize();
      const chaseDist = clamp(7.8 + zoomOffset * 0.9, 4.8, 15);
      desiredPos.copy(k).addScaledVector(mid, -chaseDist);
      desiredPos.y += 1.65 - pitch * 2.2;
      desiredLook.copy(k);
      if (rival) {
        desiredLook.lerp(rival, 0.18);
      }
      targetFov = baseFov + 5 + Math.abs(reel) * 2;
    } else if (activeMode === "combat" && (rival || contact)) {
      // Frame both kites and the thread crossing point cleanly
      if (contact) {
        mid.copy(contact);
      } else {
        mid.lerpVectors(k, rival, 0.5);
      }
      const sep = rival ? k.distanceTo(rival) : 10;
      const dist = clamp(sep * 0.78 + 11 + zoomOffset, 10, 34);
      toRival.subVectors(mid, p);
      toRival.y = 0;
      if (toRival.lengthSq() < 0.01) toRival.set(0, 0, -1);
      toRival.normalize();
      // Place camera slightly off-axis from the player toward the crossing midpoint
      desiredPos.copy(mid).addScaledVector(toRival, -dist * 0.88);
      desiredPos.x += toRival.z * dist * 0.34;
      desiredPos.z -= toRival.x * dist * 0.34;
      desiredPos.y = Math.max(p.y + 4.2, mid.y + 1.8 - pitch * 3.5);
      desiredLook.copy(mid);
      targetFov = baseFov + (ready ? 4 : 2);
    } else {
      // Third-person rooftop default (also graceful fallback when combat has no rival)
      const zoom = clamp(4.65 + zoomOffset * 0.65, 2.8, 9.5);
      desiredPos.set(
        p.x + Math.sin(angle) * zoom,
        p.y + 1.62,
        p.z + Math.cos(angle) * zoom,
      );
      const a = pitch + elev * 0.42;
      desiredLook
        .set(-Math.sin(angle) * Math.cos(a), Math.sin(a), -Math.cos(angle) * Math.cos(a))
        .multiplyScalar(24)
        .add(desiredPos);
      anchor.set(p.x, p.y + 1.5, p.z);
      blocked = resolveRooftopCollision(anchor, desiredPos, roof);
      targetFov = baseFov + (ready ? 3 : 0) + (Math.abs(reel) > 0 ? 2 : 0);
    }

    // Frame-rate-independent exponential smoothing
    const posRate = activeMode === "cinematic" ? 6.5 : 10.5;
    const lookRate = activeMode === "cinematic" ? 8.0 : 12.0;
    const posAlpha = initialized ? 1 - Math.exp(-posRate * safeDt) : 1;
    const lookAlpha = initialized ? 1 - Math.exp(-lookRate * safeDt) : 1;
    initialized = true;

    camera.position.lerp(desiredPos, posAlpha);
    currentLook.lerp(desiredLook, lookAlpha);

    // Trauma-based camera shake decay
    trauma = Math.max(0, trauma - safeDt * 1.45);
    const shakeMag = trauma * trauma * 0.24;
    if (shakeMag > 0.001) {
      camera.position.x += Math.sin(time * 67) * shakeMag;
      camera.position.y += Math.cos(time * 59) * shakeMag;
    }

    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * safeDt));
      camera.updateProjectionMatrix();
    }

    camera.lookAt(currentLook);

    return {
      mode: activeMode,
      label: CAMERA_MODE_LABELS[activeMode] || activeMode,
      yaw,
      pitch,
      fov: camera.fov,
      angle,
      blocked,
    };
  }

  function getYaw() {
    return yaw;
  }

  function getPitch() {
    return pitch;
  }

  function getState() {
    return {
      mode,
      label: CAMERA_MODE_LABELS[mode] || mode,
      yaw,
      pitch,
      zoomOffset,
      trauma,
      cinematic: mode === "cinematic",
    };
  }

  return {
    getMode,
    setMode,
    cycleMode,
    addInput,
    addTrauma,
    triggerCinematic,
    clearCinematic,
    reset,
    update,
    getYaw,
    getPitch,
    getState,
  };
}
