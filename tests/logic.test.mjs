// Deterministic unit tests for shared rules, combat state machine and physics.
// Run with: npm run test:logic
// (node --experimental-default-type=module --test tests/logic.test.mjs)
import test from "node:test";
import assert from "node:assert/strict";
import {
  COMBAT_CONFIG,
  segmentClosestPoints,
  checkThreadContact,
  bot,
  roofs,
  places,
  modes,
  roundDurations,
  dist,
  range,
} from "../src/app/rules.js";
import {
  CUT_STATES,
  createCombatState,
  stepCombat,
  applyServerResult,
  getCutBadgeLabel,
} from "../src/app/combat.js";
import {
  PHYSICS_CONFIG,
  computeWind,
  createPhysicsState,
  stepPhysics,
} from "../src/app/physics.js";

const DT = 1 / 60;

/** Player thread from (0, 1.55, 0) to (0, 30, -30). */
function playerState(overrides = {}) {
  return { p: [0, 0, 0], k: [0, 30, -30], tension: 50, ...overrides };
}
/** Crosses the player thread cleanly at t = s = 2/3, ~50.6 degrees. */
function rivalCrossing(id = "rivalA", xShift = 0) {
  return {
    id,
    state: { p: [-8 + xShift, 0, -20], k: [4 + xShift, 30, -20], tension: 50 },
  };
}
function rivalFar(id = "rivalFar") {
  return { id, state: { p: [60, 0, 60], k: [70, 30, 20], tension: 50 } };
}
function stepParams(overrides = {}) {
  return {
    t: 0,
    dt: DT,
    playerState: playerState(),
    rivals: [rivalCrossing()],
    holdCut: false,
    justPressedCut: false,
    spectator: false,
    lost: false,
    online: true,
    freeFlight: false,
    ...overrides,
  };
}

test("shared rules data stays consistent", () => {
  assert.ok(places.length >= 24, `expected >= 24 Nagpur localities, got ${places.length}`);
  for (const [name, lat, lon] of places) {
    assert.ok(typeof name === "string" && name.length > 0);
    assert.ok(lat > 20.5 && lat < 21.6, `lat out of Nagpur bounds for ${name}: ${lat}`);
    assert.ok(lon > 78.7 && lon < 79.5, `lon out of Nagpur bounds for ${name}: ${lon}`);
  }
  assert.equal(modes.length, 7);
  assert.equal(roundDurations.length, modes.length);
  assert.equal(roofs.length, 3);
  assert.ok(COMBAT_CONFIG.CUT_DURATION_MS < COMBAT_CONFIG.CLIENT_CUT_DURATION_SEC * 1000);
  assert.ok(COMBAT_CONFIG.BOT_PRESSURE_WARN_MS < COMBAT_CONFIG.BOT_PRESSURE_MS);
  const b0 = bot(0, 1000);
  assert.equal(b0.id, "bot0");
  assert.equal(b0.state.k.length, 3);
  assert.ok(Number.isFinite(b0.state.k[0]));
});

test("segmentClosestPoints finds exact intersection of crossing segments", () => {
  const r = segmentClosestPoints([0, 0, 0], [10, 0, 0], [5, -5, 0], [5, 5, 0]);
  assert.ok(r.distance < 1e-9, `distance=${r.distance}`);
  assert.ok(Math.abs(r.tA - 0.5) < 1e-9);
  assert.ok(Math.abs(r.tB - 0.5) < 1e-9);
  assert.ok(Math.abs(r.angleDeg - 90) < 1e-6);
  assert.deepEqual(
    r.midpoint.map((n) => Number(n.toFixed(6))),
    [5, 0, 0],
  );
});

test("segmentClosestPoints handles skew, parallel and endpoint cases", () => {
  // Skew lines: x-axis at y=0 and y-axis at z=2 -> minimum distance 2.
  const skew = segmentClosestPoints([-5, 0, 0], [5, 0, 0], [0, -5, 2], [0, 5, 2]);
  assert.ok(Math.abs(skew.distance - 2) < 1e-9);

  // Parallel segments: closest point is clamped to a segment end, distance stays 3.
  const par = segmentClosestPoints([0, 0, 0], [0, 0, 10], [3, 0, 0], [3, 0, 10]);
  assert.ok(Math.abs(par.distance - 3) < 1e-9);
  assert.ok(par.tA >= 0 && par.tA <= 1 && par.tB >= 0 && par.tB <= 1);

  // Disjoint collinear segments: closest endpoints, distance 4.
  const end = segmentClosestPoints([0, 0, 0], [2, 0, 0], [6, 0, 0], [10, 0, 0]);
  assert.ok(Math.abs(end.distance - 4) < 1e-9);
  assert.equal(end.tA, 1);
  assert.equal(end.tB, 0);
  assert.ok(end.angleDeg < 1e-6);
});

test("checkThreadContact accepts a clean crossing above minimum tension", () => {
  const c = checkThreadContact(playerState(), rivalCrossing().state);
  assert.equal(c.contact, true, `unexpected reason ${c.reason}`);
  assert.equal(c.inRange, true);
  assert.ok(c.distance < 0.01);
  assert.ok(c.angleDeg > 45 && c.angleDeg < 55);
  assert.ok(c.tA > 0.6 && c.tA < 0.7);
  assert.ok(c.tB > 0.6 && c.tB < 0.7);
  assert.ok(Array.isArray(c.point) && c.point.length === 3);
  // Just at the threshold is allowed, below it is LOW_TENSION.
  assert.equal(checkThreadContact(playerState({ tension: 25 }), rivalCrossing().state).contact, true);
  const low = checkThreadContact(playerState({ tension: 24.9 }), rivalCrossing().state);
  assert.equal(low.contact, false);
  assert.equal(low.reason, "LOW_TENSION");
  // inRange remains true even when contact is blocked by tension.
  assert.equal(low.inRange, true);
});

test("checkThreadContact returns explicit rejection reasons", () => {
  // Too far (and out of search range).
  const far = checkThreadContact(playerState(), rivalFar().state);
  assert.equal(far.contact, false);
  assert.equal(far.inRange, false);
  assert.equal(far.reason, "TOO_FAR");

  // Nearly parallel threads within 2.6m -> PARALLEL.
  const a = { p: [0, 0, 0], k: [0, 30, 0], tension: 50 };
  const bParallel = { p: [-0.5, 0, -1], k: [0.5, 30, -0.4], tension: 50 };
  const par = checkThreadContact(a, bParallel);
  assert.equal(par.contact, false);
  assert.equal(par.reason, "PARALLEL");
  assert.ok(par.angleDeg < COMBAT_CONFIG.MIN_CROSSING_ANGLE_DEG);

  // Crossing too close to the spools -> NEAR_HAND.
  const near = checkThreadContact(a, { p: [0.5, 0, 0], k: [0.5, 30, 0], tension: 50 });
  assert.equal(near.contact, false);
  assert.equal(near.reason, "NEAR_HAND");

  // Missing state -> NO_TARGET, never throws.
  const missing = checkThreadContact(null, rivalCrossing().state);
  assert.equal(missing.contact, false);
  assert.equal(missing.inRange, false);
  assert.equal(missing.reason, "NO_TARGET");
  assert.equal(range(null, rivalCrossing().state), false);
  assert.equal(range(playerState(), rivalCrossing().state), true);
});

test("stepCombat never cuts on a single press: IDLE -> SEARCHING -> THREAD_CONTACT", () => {
  const combat = createCombatState();
  assert.equal(combat.state, CUT_STATES.IDLE);

  // No rivals -> IDLE.
  let ev = stepCombat(combat, stepParams({ rivals: [], t: 0 }));
  assert.equal(combat.state, CUT_STATES.IDLE);
  assert.equal(ev.requestServerCut, false);
  assert.equal(ev.localCutApproved, false);

  // Rival in search range but not in contact -> SEARCHING.
  ev = stepCombat(
    combat,
    stepParams({
      t: 1,
      rivals: [{ id: "r1", state: { p: [5, 0, 0], k: [5, 30, 0], tension: 50 } }],
    }),
  );
  assert.equal(combat.state, CUT_STATES.SEARCHING);
  assert.equal(combat.targetId, "r1");
  assert.equal(ev.enteredContact, false);

  // Crossing threads -> THREAD_CONTACT.
  ev = stepCombat(combat, stepParams({ t: 1.1 }));
  assert.equal(combat.state, CUT_STATES.THREAD_CONTACT);
  assert.equal(combat.targetId, "rivalA");
  assert.equal(ev.enteredContact, true);
  assert.equal(combat.progress, 0);
  assert.equal(combat.cutSuccesses, 0);

  // Tapping X without contact fails with TOO_FAR and awards nothing.
  const tapCombat = createCombatState();
  ev = stepCombat(
    tapCombat,
    stepParams({ t: 2, rivals: [rivalFar()], justPressedCut: true }),
  );
  assert.equal(tapCombat.state, CUT_STATES.CUT_FAILED);
  assert.equal(tapCombat.reason, "TOO_FAR");
  assert.equal(getCutBadgeLabel(tapCombat), "TOO FAR");
  assert.equal(ev.localCutApproved, false);
  assert.equal(tapCombat.cutSuccesses, 0);
  assert.equal(tapCombat.cutAttempts, 1);
  assert.equal(tapCombat.progress, 0);
});

test("stepCombat sustained hold fills progress and only then succeeds (offline bot)", () => {
  const combat = createCombatState();
  const rivals = [{ ...rivalCrossing("bot0") }];
  let t = 0;
  let events = stepCombat(combat, stepParams({ t, rivals, online: false }));
  assert.equal(combat.state, CUT_STATES.THREAD_CONTACT);

  // First frame of holding X: progress starts but is far from a cut.
  t += DT;
  events = stepCombat(combat, stepParams({ t, dt: DT, rivals, holdCut: true, online: false }));
  assert.equal(combat.state, CUT_STATES.CUTTING);
  assert.ok(combat.progress > 0 && combat.progress < 0.05);
  assert.equal(combat.cutSuccesses, 0);
  assert.equal(events.cutPayload.action, "start");
  assert.equal(events.cutPayload.target, "bot0");
  assert.equal(events.localCutApproved, false);
  assert.equal(events.requestServerCut, false);

  // Hold until the bar fills (client cut takes ~1.35s at ideal speed).
  let steps = 1;
  let lastEvents = events;
  while (combat.state === CUT_STATES.CUTTING && steps < 400) {
    t += DT;
    steps++;
    lastEvents = stepCombat(
      combat,
      stepParams({ t, dt: DT, rivals, holdCut: true, online: false }),
    );
    if (combat.state !== CUT_STATES.CUT_SUCCESS) events = lastEvents;
  }
  assert.ok(steps > 1.0 / DT, `cut finished too fast: ${steps} steps`);
  assert.ok(steps < 2.2 / DT, `cut took too long: ${steps} steps`);
  assert.equal(events.cutPayload.action, "hold");
  assert.equal(combat.state, CUT_STATES.CUT_SUCCESS);
  assert.equal(lastEvents.localCutApproved, true);
  assert.equal(combat.cutSuccesses, 1);
  assert.equal(combat.cutAttempts, 1);
  assert.equal(combat.message, "KAI PO CHE! +100");
  assert.equal(getCutBadgeLabel(combat), "KAI PO CHE");

  // Cooldown blocks immediate re-cut.
  t += DT;
  events = stepCombat(combat, stepParams({ t, dt: DT, rivals, holdCut: true, online: false }));
  assert.equal(events.localCutApproved, false);
  assert.equal(events.requestServerCut, false);
  assert.equal(combat.state, CUT_STATES.CUT_SUCCESS);
  assert.equal(combat.progress, 0);
});

test("stepCombat online cuts wait for server approval instead of succeeding locally", () => {
  const combat = createCombatState();
  const rivals = [rivalCrossing("bot0")];
  let t = 0;
  stepCombat(combat, stepParams({ t, rivals }));
  let events;
  let steps = 0;
  while (!combat.waitingServer && steps < 400) {
    t += DT;
    steps++;
    events = stepCombat(combat, stepParams({ t, dt: DT, rivals, holdCut: true }));
    assert.equal(events.localCutApproved, false);
  }
  assert.equal(combat.waitingServer, true);
  assert.equal(combat.state, CUT_STATES.CUTTING);
  assert.equal(combat.progress, 1);
  assert.equal(combat.cutAttempts, 1);
  assert.equal(combat.cutSuccesses, 0);
  // Next frame keeps sending a hold payload and never succeeds locally.
  t += DT;
  events = stepCombat(combat, stepParams({ t, dt: DT, rivals, holdCut: true }));
  assert.equal(events.cutPayload.action, "hold");
  assert.equal(events.cutPayload.progress, 1);
  assert.equal(events.localCutApproved, false);
  assert.equal(combat.state, CUT_STATES.CUTTING);

  // Server approval finalizes the cut.
  applyServerResult(combat, { t, hit: true, target: "bot0", cutState: { status: "approved" } });
  assert.equal(combat.state, CUT_STATES.CUT_SUCCESS);
  assert.equal(combat.cutSuccesses, 1);
  assert.equal(combat.waitingServer, false);
});

test("stepCombat contact loss and releasing X cancel progress", () => {
  // Contact lost mid-cut.
  const c1 = createCombatState();
  let t = 0;
  stepCombat(c1, stepParams({ t, rivals: [rivalCrossing("bot0")] }));
  for (let i = 0; i < 20; i++) {
    t += DT;
    stepCombat(c1, stepParams({ t, dt: DT, rivals: [rivalCrossing("bot0")], holdCut: true }));
  }
  assert.equal(c1.state, CUT_STATES.CUTTING);
  assert.ok(c1.progress > 0.05);
  t += DT;
  const lostEv = stepCombat(c1, stepParams({ t, dt: DT, rivals: [rivalFar()], holdCut: true }));
  assert.equal(c1.state, CUT_STATES.CUT_FAILED);
  assert.equal(c1.reason, "CONTACT_LOST");
  assert.equal(c1.progress, 0);
  assert.equal(lostEv.failedReason, "CONTACT_LOST");
  assert.equal(lostEv.cutPayload.action, "cancel");
  assert.equal(lostEv.localCutApproved, false);

  // Releasing X after building progress fails with RELEASED.
  const c2 = createCombatState();
  t = 0;
  stepCombat(c2, stepParams({ t, rivals: [rivalCrossing("bot0")] }));
  for (let i = 0; i < 20; i++) {
    t += DT;
    stepCombat(c2, stepParams({ t, dt: DT, rivals: [rivalCrossing("bot0")], holdCut: true }));
  }
  t += DT;
  const relEv = stepCombat(c2, stepParams({ t, dt: DT, rivals: [rivalCrossing("bot0")], holdCut: false }));
  assert.equal(c2.state, CUT_STATES.CUT_FAILED);
  assert.equal(c2.reason, "RELEASED");
  assert.equal(c2.progress, 0);
  assert.equal(relEv.cutPayload.action, "cancel");

  // Spectator / lost states reset to IDLE.
  const c3 = createCombatState();
  c3.state = CUT_STATES.CUTTING;
  c3.progress = 0.5;
  stepCombat(c3, stepParams({ spectator: true }));
  assert.equal(c3.state, CUT_STATES.IDLE);
  assert.equal(c3.progress, 0);
});

test("stepCombat switches target safely and restarts cut progress", () => {
  const combat = createCombatState();
  const farCross = rivalCrossing("rivalA", 2); // in contact (~2m away)
  const closeCross = rivalCrossing("rivalB", 0); // in contact (~0m away)
  let t = 0;
  stepCombat(combat, stepParams({ t, rivals: [farCross] }));
  assert.equal(combat.targetId, "rivalA");
  assert.equal(combat.state, CUT_STATES.THREAD_CONTACT);
  for (let i = 0; i < 30; i++) {
    t += DT;
    stepCombat(combat, stepParams({ t, dt: DT, rivals: [farCross], holdCut: true }));
  }
  assert.equal(combat.state, CUT_STATES.CUTTING);
  assert.ok(combat.progress > 0.2, `progress=${combat.progress}`);

  // Closer rival enters contact and becomes the best target mid-cut.
  t += DT;
  const ev = stepCombat(
    combat,
    stepParams({ t, dt: DT, rivals: [farCross, closeCross], holdCut: true }),
  );
  assert.equal(combat.targetId, "rivalB");
  assert.equal(ev.cutPayload.target, "rivalB");
  assert.equal(ev.cutPayload.action, "start");
  assert.ok(combat.progress < 0.05, `progress should restart, got ${combat.progress}`);
  assert.equal(combat.cutSuccesses, 0);
});

test("applyServerResult handles approval, rejection, contact break and ignores idle rejections", () => {
  // Approval.
  let c = createCombatState();
  c.waitingServer = true;
  c.cutAttempts = 1;
  assert.equal(
    applyServerResult(c, { t: 10, hit: true, target: "bot0", cutState: { status: "approved" } }),
    true,
  );
  assert.equal(c.state, CUT_STATES.CUT_SUCCESS);
  assert.equal(c.waitingServer, false);
  assert.equal(c.cutSuccesses, 1);
  assert.equal(c.message, "KAI PO CHE! +100");
  assert.ok(c.cooldownUntil > 10);

  // Legacy instant-cut rejection -> actionable message, failure state, progress reset.
  c = createCombatState();
  c.waitingServer = true;
  c.progress = 1;
  c.state = CUT_STATES.CUTTING;
  assert.equal(
    applyServerResult(c, {
      t: 20,
      hit: false,
      target: "bot0",
      cutState: { status: "rejected", reason: "instant-cut-blocked" },
    }),
    false,
  );
  assert.equal(c.state, CUT_STATES.CUT_FAILED);
  assert.equal(c.waitingServer, false);
  assert.equal(c.reason, "instant-cut-blocked");
  assert.match(c.message, /hold X/i);
  assert.equal(c.progress, 0);
  assert.ok(c.failUntil > 20);

  // Contact lost while waiting for server confirmation.
  c = createCombatState();
  c.waitingServer = true;
  c.progress = 1;
  c.state = CUT_STATES.CUTTING;
  applyServerResult(c, {
    t: 30,
    hit: false,
    cutState: { status: "contact", reason: "NOT_CROSSING" },
  });
  assert.equal(c.state, CUT_STATES.CUT_FAILED);
  assert.equal(c.reason, "NOT_CROSSING");
  assert.equal(c.message, "Thread contact lost");

  // Rejection when not waiting on the server must not clobber THREAD_CONTACT.
  c = createCombatState();
  c.state = CUT_STATES.THREAD_CONTACT;
  applyServerResult(c, {
    t: 40,
    hit: false,
    cutState: { status: "rejected", reason: "COOLDOWN" },
  });
  assert.equal(c.state, CUT_STATES.THREAD_CONTACT);
  assert.equal(c.waitingServer, false);

  // Badge labels.
  assert.equal(getCutBadgeLabel({ state: CUT_STATES.IDLE }), "IDLE");
  assert.equal(getCutBadgeLabel({ state: CUT_STATES.SEARCHING }), "SEARCHING");
  assert.equal(getCutBadgeLabel({ state: CUT_STATES.THREAD_CONTACT }), "THREAD CONTACT");
  assert.equal(getCutBadgeLabel({ state: CUT_STATES.CUTTING }), "CUTTING");
  assert.equal(getCutBadgeLabel({ state: CUT_STATES.CUT_SUCCESS }), "KAI PO CHE");
  assert.equal(getCutBadgeLabel({ state: CUT_STATES.CUT_FAILED, reason: "TOO_FAR" }), "TOO FAR");
  assert.equal(getCutBadgeLabel({ state: CUT_STATES.CUT_FAILED, reason: "PARALLEL" }), "CUT FAILED");
});

test("physics is deterministic and fixed-timestep independent", () => {
  const ctrl = {
    moveX: 0.4,
    moveZ: 1,
    running: true,
    steerX: 0.6,
    steerY: 0.25,
    reel: 0.4,
    wheelDelta: 0,
  };
  // Same input sequence twice -> bit-identical state.
  const a = createPhysicsState(0);
  const b = createPhysicsState(0);
  for (let i = 0; i < 120; i++) {
    stepPhysics(a, ctrl, 1 / 60, { simTime: i / 60 });
    stepPhysics(b, ctrl, 1 / 60, { simTime: i / 60 });
  }
  assert.deepEqual(a, b);

  // 60 frames at 30 FPS vs 120 frames at 60 FPS over the same 2s -> matching state.
  const slow = createPhysicsState(0);
  const fast = createPhysicsState(0);
  for (let i = 0; i < 60; i++) {
    stepPhysics(slow, ctrl, 1 / 30, { simTime: i / 30 });
  }
  for (let i = 0; i < 120; i++) {
    stepPhysics(fast, ctrl, 1 / 60, { simTime: i / 60 });
  }
  for (const key of ["len", "side", "height", "tension"]) {
    assert.ok(
      Math.abs(slow[key] - fast[key]) < 1e-6,
      `${key}: ${slow[key]} vs ${fast[key]}`,
    );
  }
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(slow.p[i] - fast.p[i]) < 1e-6, `p[${i}] mismatch`);
    assert.ok(Math.abs(slow.k[i] - fast.k[i]) < 1e-5, `k[${i}] mismatch`);
  }
  assert.equal(slow.roofIndex, fast.roofIndex);
});

test("physics enforces rooftop bounds, line limits, tether and tension clamps", () => {
  // Straight line to +x (yaw 0, moveZ positive rotates to -z? use moveX with yaw=0).
  const s = createPhysicsState(0);
  const roof = roofs[0];
  for (let i = 0; i < 600; i++) {
    stepPhysics(s, { moveX: 1, moveZ: 0, running: true, yaw: 0, reel: 0.5, steerX: 0.6 }, 1 / 60, {
      simTime: i / 60,
    });
  }
  // Walking east crosses the bridge onto Tank House (roof index 1) and clamps
  // at that roof's far edge instead of walking off into the sky.
  assert.ok([0, 1].includes(s.roofIndex), `unexpected roof ${s.roofIndex}`);
  const activeRoof = roofs[s.roofIndex];
  const maxX = activeRoof[0] + activeRoof[3] / 2 - PHYSICS_CONFIG.ROOF_MARGIN;
  assert.ok(s.p[0] <= maxX + 1e-6, `x=${s.p[0]} maxX=${maxX}`);
  assert.ok(s.p[0] > maxX - 2, "player should have walked towards the edge");
  assert.ok(Math.abs(s.p[1] - activeRoof[1]) < 1e-9, "player stays on rooftop height");
  assert.ok(s.len >= PHYSICS_CONFIG.LINE_MIN - 1e-9);
  // Tether guard: spool (p + SPOOL_HEIGHT) to kite never exceeds len * 1.12 (+ small epsilon).
  const spool = [s.p[0], s.p[1] + PHYSICS_CONFIG.SPOOL_HEIGHT, s.p[2]];
  const tether = Math.hypot(s.k[0] - spool[0], s.k[1] - spool[1], s.k[2] - spool[2]);
  assert.ok(tether <= s.len * 1.12 + 1e-4, `tether=${tether} max=${s.len * 1.12}`);
  assert.ok(s.k[1] >= s.p[1] + 2.2 - 1e-6, "kite stays above the rooftop");
  assert.ok(s.tension >= PHYSICS_CONFIG.TENSION_MIN && s.tension <= PHYSICS_CONFIG.TENSION_MAX);

  // Reeling lets line out up to LINE_MAX and reels it back to LINE_MIN.
  for (let i = 0; i < 60 * 12; i++) {
    stepPhysics(s, { reel: -1 }, 1 / 60, { simTime: i / 60 });
  }
  assert.ok(Math.abs(s.len - PHYSICS_CONFIG.LINE_MAX) < 1e-6);
  for (let i = 0; i < 60 * 12; i++) {
    stepPhysics(s, { reel: 1 }, 1 / 60, { simTime: i / 60 });
  }
  assert.ok(Math.abs(s.len - PHYSICS_CONFIG.LINE_MIN) < 1e-6);

  // Jump leaves the roof and lands back.
  const j = createPhysicsState(0);
  stepPhysics(j, { jumpPressed: true }, 1 / 60, { simTime: 0 });
  stepPhysics(j, { jumpPressed: true }, 1 / 60, { simTime: 1 / 60 });
  assert.ok(j.p[1] > roofs[0][1], "jump should lift the player");
  for (let i = 0; i < 240; i++) stepPhysics(j, {}, 1 / 60, { simTime: i / 60 });
  assert.ok(Math.abs(j.p[1] - roofs[0][1]) < 1e-6, "player lands back on roof");

  // Drone / spectator mode clamps altitude.
  const drone = createPhysicsState(0, roofs, true);
  for (let i = 0; i < 60 * 20; i++) {
    stepPhysics(drone, { droneVert: -1 }, 1 / 60, { simTime: i / 60, spectator: true });
  }
  assert.ok(Math.abs(drone.p[1] - PHYSICS_CONFIG.DRONE_MIN_Y) < 1e-6);
  for (let i = 0; i < 60 * 20; i++) {
    stepPhysics(drone, { droneVert: 1 }, 1 / 60, { simTime: i / 60, spectator: true });
  }
  assert.ok(Math.abs(drone.p[1] - PHYSICS_CONFIG.DRONE_MAX_Y) < 1e-6);

  // Wind is deterministic and bounded.
  const w1 = computeWind(1.25);
  const w2 = computeWind(1.25);
  assert.deepEqual(w1, w2);
  assert.ok(w1.speed >= 4);
  assert.ok(w1.gust >= -1 && w1.gust <= 1);
});

test("dist helper is Euclidean 3D distance", () => {
  assert.equal(dist([0, 0, 0], [3, 4, 0]), 5);
  assert.ok(Math.abs(dist([1, 2, 3], [1, 2, 3])) < 1e-12);
});
