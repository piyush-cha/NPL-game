import { roofs as DEFAULT_ROOFS } from "./rules.js";

/**
 * Tunable kite & rooftop physics configuration.
 * All simulation runs on a fixed timestep accumulator for FPS independence.
 */
export const PHYSICS_CONFIG = {
  // Fixed timestep
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,
  MAX_SUBSTEPS: 6,

  // Player movement & jump
  WALK_SPEED: 3.2,
  RUN_SPEED: 5.8,
  DRONE_SPEED_MULT: 4.0,
  DRONE_VERT_SPEED: 10.0,
  DRONE_MIN_Y: 16,
  DRONE_MAX_Y: 80,
  DRONE_BOUND_XZ: 170,
  JUMP_VELOCITY: 5.8,
  GRAVITY_PLAYER: 15.0,
  ROOF_MARGIN: 0.45,

  // Wind model (Nagpur winter afternoon breeze)
  WIND_BASE_SPEED: 14.0,
  WIND_GUST_AMP: 4.0,
  WIND_GUST_FREQ: 0.38,
  WIND_CHOP_AMP: 1.9,
  WIND_CHOP_FREQ: 1.55,
  WIND_DIR_BASE_AZ: 0.05,
  WIND_DIR_SWAY_AMP: 0.095,
  WIND_DIR_SWAY_FREQ: 0.87,

  // Kite aerodynamics & mass
  KITE_MASS: 0.14,
  KITE_MASS_LIGHT_MULT: 0.85,
  LIFT_GAIN: 0.012,
  LIFT_BASE: 0.02,
  FLUTTER_AMP: 0.024,
  FLUTTER_FREQ: 2.3,
  GRAVITY_KITE: 1.35,
  SPRING_PULL_GAIN: 15.0,
  DRAG_NORMAL: 6.0,
  DRAG_LIGHT: 5.0,
  STEER_SIDE_RATE: 0.84,
  STEER_HEIGHT_RATE: 0.65,
  SIDE_MIN: -1.52,
  SIDE_MAX: 1.52,
  HEIGHT_MIN: 0.12,
  HEIGHT_MAX: 1.23,
  LIGHT_KITE_SPEED_MULT: 1.22,

  // String / manjha
  LINE_MIN: 10,
  LINE_MAX: 68,
  LINE_DEFAULT: 30,
  REEL_SPEED: 12.0,
  WHEEL_REEL_MULT: 0.04,
  SPOOL_HEIGHT: 1.6,
  TENSION_BASE: 35,
  TENSION_WIND_MULT: 1.5,
  TENSION_VEL_MULT: 0.77,
  TENSION_REEL_MULT: 24,
  TENSION_MIN: 9,
  TENSION_MAX: 100,
  SAG_SCALE: 0.023,

  // Banking & attitude
  BANK_MAX: 0.62,
  BANK_VEL_MULT: 0.022,
  BANK_FLUTTER_AMP: 0.1,
  BANK_FLUTTER_FREQ: 5.2,
  PITCH_MIN: -0.58,
  PITCH_MAX: 0.35,
  PITCH_VEL_MULT: 0.014,
  YAW_VEL_MULT: 0.012,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Computes current Nagpur afternoon wind speed, gust factor, and direction.
 */
export function computeWind(t, cfg = PHYSICS_CONFIG) {
  const slowWave = Math.sin(t * cfg.WIND_GUST_FREQ);
  const chopWave = Math.cos(t * cfg.WIND_CHOP_FREQ);
  const speed = Math.max(
    4,
    cfg.WIND_BASE_SPEED + cfg.WIND_GUST_AMP * slowWave + cfg.WIND_CHOP_AMP * chopWave,
  );
  const direction =
    cfg.WIND_DIR_BASE_AZ + cfg.WIND_DIR_SWAY_AMP * Math.sin(t * cfg.WIND_DIR_SWAY_FREQ);
  const gust = clamp((speed - cfg.WIND_BASE_SPEED) / (cfg.WIND_GUST_AMP + cfg.WIND_CHOP_AMP), -1, 1);
  return {
    speed,
    direction,
    gust,
    vx: Math.sin(direction) * speed,
    vy: 0.45 * gust,
    vz: -Math.cos(direction) * speed,
  };
}

/**
 * Creates initial mutable physics state for a flyer.
 */
export function createPhysicsState(roofIndex = 0, roofs = DEFAULT_ROOFS, spectator = false) {
  const roof = roofs[roofIndex] || roofs[0];
  const p = [roof[0], roof[1] + (spectator ? 12 : 0), roof[2]];
  const k = [p[0] + 1, p[1] + 18, p[2] - 24];
  return {
    accumulator: 0,
    roofIndex,
    roof,
    p,
    k,
    vel: [0, 0, 0],
    aim: [...k],
    len: PHYSICS_CONFIG.LINE_DEFAULT,
    height: 0.62,
    side: 0,
    tension: 50,
    sag: 1.15,
    wind: PHYSICS_CONFIG.WIND_BASE_SPEED,
    windDir: PHYSICS_CONFIG.WIND_DIR_BASE_AZ,
    windGust: 0,
    jump: 0,
    elev: 0.62,
    kitePitch: -0.22,
    kiteYaw: 0,
    kiteRoll: 0,
    moveLen: 0,
    relativeSpeed: 0,
  };
}

/**
 * Returns true if (tx, tz) is inside a solid rooftop obstacle (stairwell, tank, AC).
 */
export function isRoofObstacle(tx, tz, roof) {
  const [rx, , rz, w, d] = roof;
  const left = rx - w / 2;
  const right = rx + w / 2;
  const back = rz + d / 2;
  const front = rz - d / 2;
  return (
    (tx > right - 3.5 && tz > back - 2.86) ||
    Math.hypot(tx - left - 1.4, tz - front - 1.4) <= 1.12 ||
    (tx > right - 1.2 && tz < front + 2.7)
  );
}

/**
 * Performs a single fixed-timestep simulation step.
 */
function fixedStep(state, ctrl, dt, cfg, roofs, spectator, isLightKite, simTime) {
  // 1. Player movement on rooftop or drone flight
  const mx = ctrl.moveX || 0;
  const mz = ctrl.moveZ || 0;
  const ml = Math.hypot(mx, mz);
  const nmx = ml > 1 ? mx / ml : mx;
  const nmz = ml > 1 ? mz / ml : mz;
  const cosY = Math.cos(ctrl.yaw || 0);
  const sinY = Math.sin(ctrl.yaw || 0);
  const rx = nmx * cosY + nmz * sinY;
  const rz = -nmx * sinY + nmz * cosY;
  state.moveLen = Math.min(1, ml);

  const step = (ctrl.running ? cfg.RUN_SPEED : cfg.WALK_SPEED) * dt;

  if (spectator) {
    state.p[0] = clamp(state.p[0] + rx * step * cfg.DRONE_SPEED_MULT, -cfg.DRONE_BOUND_XZ, cfg.DRONE_BOUND_XZ);
    state.p[2] = clamp(state.p[2] + rz * step * cfg.DRONE_SPEED_MULT, -cfg.DRONE_BOUND_XZ, cfg.DRONE_BOUND_XZ);
    state.p[1] = clamp(
      state.p[1] + (ctrl.droneVert || 0) * dt * cfg.DRONE_VERT_SPEED,
      cfg.DRONE_MIN_Y,
      cfg.DRONE_MAX_Y,
    );
  } else {
    const roof = roofs[state.roofIndex] || state.roof;
    const [cx, cy, cz, w, d] = roof;
    const left = cx - w / 2;
    const right = cx + w / 2;
    const back = cz + d / 2;
    const front = cz - d / 2;

    let nx = state.p[0] + rx * step;
    let nz = state.p[2] + rz * step;

    // Smooth continuous bridge between Sun Terrace (0) and Tank House (1)
    const onBridge =
      state.roofIndex < 2 && nz > -2.5 && nz < -1.0 && nx > 6.3 && nx < 9.9;
    if (onBridge) {
      if (nx > 8.1 && state.roofIndex === 0) {
        state.roofIndex = 1;
        state.roof = roofs[1];
      } else if (nx < 8.1 && state.roofIndex === 1) {
        state.roofIndex = 0;
        state.roof = roofs[0];
      }
    } else {
      nx = clamp(nx, left + cfg.ROOF_MARGIN, right - cfg.ROOF_MARGIN);
      nz = clamp(nz, front + cfg.ROOF_MARGIN, back - cfg.ROOF_MARGIN);
    }

    // Axis-separated sliding collision
    const curRoof = state.roof;
    if (!isRoofObstacle(nx, state.p[2], curRoof)) state.p[0] = nx;
    if (!isRoofObstacle(state.p[0], nz, curRoof)) state.p[2] = nz;

    // Jump & gravity
    if (ctrl.jumpPressed && state.p[1] <= cy + 0.002) {
      state.jump = cfg.JUMP_VELOCITY;
    }
    state.jump -= cfg.GRAVITY_PLAYER * dt;
    state.p[1] = Math.max(cy, state.p[1] + state.jump * dt);
    if (state.p[1] === cy) state.jump = 0;
  }

  // 2. Wind field
  const wInfo = computeWind(simTime, cfg);
  state.wind = wInfo.speed;
  state.windDir = wInfo.direction;
  state.windGust = wInfo.gust;

  // 3. String length & kite steering
  const speedMult = isLightKite ? cfg.LIGHT_KITE_SPEED_MULT : 1.0;
  const massMult = isLightKite ? cfg.KITE_MASS_LIGHT_MULT : 1.0;
  const reel = ctrl.reel || 0;
  state.len = clamp(state.len - reel * dt * cfg.REEL_SPEED, cfg.LINE_MIN, cfg.LINE_MAX);
  state.side = clamp(
    state.side + (ctrl.steerX || 0) * dt * cfg.STEER_SIDE_RATE * speedMult,
    cfg.SIDE_MIN,
    cfg.SIDE_MAX,
  );
  state.height = clamp(
    state.height + (ctrl.steerY || 0) * dt * cfg.STEER_HEIGHT_RATE * speedMult,
    cfg.HEIGHT_MIN,
    cfg.HEIGHT_MAX,
  );

  // 4. Aerodynamic equilibrium aim point + spring/drag/gravity/mass
  const elev =
    state.height +
    cfg.LIFT_GAIN * (wInfo.speed - cfg.WIND_BASE_SPEED) +
    cfg.FLUTTER_AMP * Math.sin(simTime * cfg.FLUTTER_FREQ);
  const az = state.side + wInfo.direction;
  state.elev = elev;

  const ax = Math.sin(az) * Math.cos(elev) * state.len + state.p[0];
  const ay = Math.sin(elev) * state.len + state.p[1] + cfg.SPOOL_HEIGHT;
  const azPos = -Math.cos(az) * Math.cos(elev) * state.len + state.p[2];
  state.aim[0] = ax;
  state.aim[1] = ay;
  state.aim[2] = azPos;

  const pull = (cfg.SPRING_PULL_GAIN * speedMult) / massMult;
  const gravityDrop = cfg.GRAVITY_KITE * massMult * (1 - clamp(wInfo.speed / 22, 0, 0.72));
  const drag = Math.exp(-dt * (isLightKite ? cfg.DRAG_LIGHT : cfg.DRAG_NORMAL));

  state.vel[0] = (state.vel[0] + (ax - state.k[0]) * dt * pull) * drag;
  state.vel[1] = (state.vel[1] + (ay - state.k[1] - gravityDrop * 0.25) * dt * pull) * drag;
  state.vel[2] = (state.vel[2] + (azPos - state.k[2]) * dt * pull) * drag;

  state.k[0] += state.vel[0] * dt;
  state.k[1] += state.vel[1] * dt;
  state.k[2] += state.vel[2] * dt;

  // Hard string length tether guard so kite never detaches unrealistically
  const spX = state.p[0];
  const spY = state.p[1] + cfg.SPOOL_HEIGHT;
  const spZ = state.p[2];
  const dx = state.k[0] - spX;
  const dy = state.k[1] - spY;
  const dz = state.k[2] - spZ;
  const distK = Math.hypot(dx, dy, dz);
  const maxAllowed = state.len * 1.12;
  if (distK > maxAllowed && distK > 0.001) {
    const scale = maxAllowed / distK;
    state.k[0] = spX + dx * scale;
    state.k[1] = spY + dy * scale;
    state.k[2] = spZ + dz * scale;
  }

  // Keep kite safely above ground/rooftop
  const minKiteY = state.p[1] + 2.2;
  if (state.k[1] < minKiteY) {
    state.k[1] = minKiteY;
    if (state.vel[1] < 0) state.vel[1] = 0;
  }

  // 5. Tension, sag, and kite attitude (banking/roll)
  const vLen = Math.hypot(state.vel[0], state.vel[1], state.vel[2]);
  state.relativeSpeed = vLen;
  state.tension = clamp(
    cfg.TENSION_BASE +
      wInfo.speed * cfg.TENSION_WIND_MULT +
      vLen * cfg.TENSION_VEL_MULT +
      reel * cfg.TENSION_REEL_MULT,
    cfg.TENSION_MIN,
    cfg.TENSION_MAX,
  );
  state.sag = (cfg.TENSION_MAX - state.tension) * cfg.SAG_SCALE;

  state.kitePitch = clamp(-0.22 + state.vel[1] * cfg.PITCH_VEL_MULT, cfg.PITCH_MIN, cfg.PITCH_MAX);
  state.kiteYaw = -state.side + clamp(state.vel[0] * cfg.YAW_VEL_MULT, -0.35, 0.35);
  state.kiteRoll = clamp(
    Math.sin(simTime * cfg.BANK_FLUTTER_FREQ) * cfg.BANK_FLUTTER_AMP -
      state.vel[0] * cfg.BANK_VEL_MULT,
    -cfg.BANK_MAX,
    cfg.BANK_MAX,
  );
}

/**
 * Advances physics using a fixed-timestep accumulator so behavior is identical at 30/60/120+ FPS.
 */
export function stepPhysics(state, ctrl, frameDt, options = {}) {
  const cfg = options.config || PHYSICS_CONFIG;
  const roofs = options.roofs || DEFAULT_ROOFS;
  const spectator = !!options.spectator;
  const isLightKite = !!options.isLightKite;
  const baseTime = options.simTime || 0;

  // Apply instantaneous wheel reel before stepping
  if (ctrl.wheelDelta) {
    state.len = clamp(
      state.len + ctrl.wheelDelta * cfg.WHEEL_REEL_MULT,
      cfg.LINE_MIN,
      cfg.LINE_MAX,
    );
  }

  const clampedDt = clamp(frameDt || 0, 0, cfg.MAX_FRAME_DT);
  state.accumulator += clampedDt;

  let steps = 0;
  let jumped = false;
  while (state.accumulator >= cfg.FIXED_DT && steps < cfg.MAX_SUBSTEPS) {
    fixedStep(
      state,
      { ...ctrl, jumpPressed: ctrl.jumpPressed && !jumped },
      cfg.FIXED_DT,
      cfg,
      roofs,
      spectator,
      isLightKite,
      baseTime + steps * cfg.FIXED_DT,
    );
    jumped = true;
    state.accumulator -= cfg.FIXED_DT;
    steps++;
  }

  if (steps === cfg.MAX_SUBSTEPS && state.accumulator > cfg.FIXED_DT) {
    state.accumulator = cfg.FIXED_DT * 0.5;
  }

  return steps;
}
