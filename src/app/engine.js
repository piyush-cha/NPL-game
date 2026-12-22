import * as T from "three";
import { district } from "./district";
import {
  roofs,
  outfits,
  bot,
  roundDurations,
  COMBAT_CONFIG,
} from "./rules";
import { createPhysicsState, stepPhysics } from "./physics";
import {
  CUT_STATES,
  createCombatState,
  stepCombat,
  applyServerResult,
  getCutBadgeLabel,
} from "./combat";
import { createPilot, createContactSparks } from "./models";
import {
  CAMERA_MODES,
  CAMERA_MODE_LABELS,
  createCameraController,
} from "./camera";
import { sound } from "./sound";

const V = T.Vector3;

function describeThread(owner, opponent, tv) {
  const pos = tv.line.geometry.attributes.position;
  const n = pos.count;
  const span =
    n > 1
      ? Math.hypot(
          pos.getX(0) - pos.getX(n - 1),
          pos.getY(0) - pos.getY(n - 1),
          pos.getZ(0) - pos.getZ(n - 1),
        )
      : 0;
  return {
    owner,
    opponent,
    visible: !!tv.line.visible && !!tv.ribbon.visible,
    span: Number(span.toFixed(2)),
    lineColor: `#${tv.line.material.color.getHexString()}`,
    ribbonColor: `#${tv.ribbon.material.color.getHexString()}`,
    lineOpacity: tv.line.material.opacity,
    ribbonOpacity: tv.ribbon.material.opacity,
  };
}

export async function mount(host, options, input, update) {
  const { place, mode, code, locationId, locationName, me, prefs, watch, api } =
    options;
  const level = ["Low", "Balanced", "High"].indexOf(prefs.graphics);
  const spectator = watch || mode === 6;
  const freeFlight = mode === 1;

  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(62, 1, 0.08, 860);
  const renderer = new T.WebGLRenderer({
    antialias: level > 0,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = !!level;
  renderer.shadowMap.type = T.PCFShadowMap;

  const cacheKey = "__nplManewadaData";
  const data = place
    ? null
    : (globalThis[cacheKey] ??
      (await fetch("/manewada.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (globalThis[cacheKey] = j))
        .catch(() => null)));

  if (input.done) {
    renderer.dispose();
    return;
  }

  const world = district(scene, data, level, place, mode === 3);
  const animate = world.animate;
  const sky = world.sky;
  host.appendChild(renderer.domElement);

  let ratio = Math.min(devicePixelRatio, [1, 1.45, 2][level]);
  function resize() {
    renderer.setPixelRatio(ratio);
    renderer.setSize(host.clientWidth, host.clientHeight);
    cam.aspect = host.clientWidth / host.clientHeight;
    cam.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);

  // Modular physics, combat, camera, models, and contact sparks
  const phys = createPhysicsState(options.roof, roofs, spectator);
  const combat = createCombatState();
  const camCtrl = createCameraController(cam, {
    baseFov: 62,
    initialMode: "third",
  });
  const self = createPilot(scene, me.style, {
    isOpponent: false,
    segments: 30,
    outfits,
  });
  self.setVisible(!spectator);
  const sparks = createContactSparks(scene, 18);

  let t = 0;
  let last = performance.now();
  let raf;
  let disposed = false;
  let storageMode = "";
  let hitAt = -8;
  let lostAt = -8;
  let next = 0;
  let frame = 0;
  let stamp = 0;
  let notice = "";
  let until = 0;
  let noticeWarn = false;
  let offset = 0;
  let busy = false;
  let online = false;
  let joined = false;
  let peers = [];
  const rivals = new Map();
  let score = 0;
  let champ = "";
  let focusKitePos = null;
  let focusKiteUntil = 0;
  let near = false;
  let finished = false;
  let ranking = [];
  const botScores = { bot0: 0, bot1: 0 };
  const roundDur = roundDurations[mode] || 0;
  let isWinner = false;
  let wasContact = false;
  let fpsTime = 0;
  let serverClock = null;
  let matchResult = null;
  let tieResult = false;
  let myCoins = me?.coins || 0;
  let roomMeta = null;
  let roomFailure = "";
  let finalResult = null;
  let clockSync = { serverNow: 0, perfAt: 0, bestRtt: Infinity };
  const getServerNowMs = () =>
    clockSync.perfAt > 0
      ? clockSync.serverNow + (performance.now() - clockSync.perfAt)
      : Date.now() + offset;
  let pendingCutSync = false;
  let lastCutPayload = {
    action: "none",
    target: "",
    progress: 0,
    tension: 50,
    contactPoint: null,
  };

  const show = (msg, d = 2, warn = false) => {
    notice = msg;
    until = t + d;
    noticeWarn = warn;
  };

  show(
    spectator
      ? "Drone view • move to explore"
      : "Cross threads & HOLD X to cut",
    4,
  );

  const playerState = () => ({
    p: [...phys.p],
    k: [...phys.k],
    tension: Math.round(phys.tension),
    watch: spectator,
    msg: input.msgUntil > Date.now() ? input.msg : "",
    wave: input.wave > Date.now(),
  });

  function snapRival(v) {
    if (!v || t - v.loss < 4.9) return;
    v.loss = t;
    v.model.origin = v.model.kite.position.clone();
    v.model.kite.rotation.z = 0.65;
    focusKitePos = v.model.origin.clone();
    focusKiteUntil = t + 1.05;
    camCtrl.triggerCinematic({
      target: v.model.origin,
      duration: 1.05,
      reason: "cut",
      now: t,
    });
    camCtrl.addTrauma(0.5);
  }

  function applyLocalCut(targetId) {
    hitAt = t;
    score += 100;
    snapRival(rivals.get(targetId));
    sound.event("win");
    show("KAI PO CHE!   +100", 2.4);
  }

  async function sync(cutPayload) {
    if (busy || disposed || input.done || finished) return;
    busy = true;
    const payload = cutPayload || lastCutPayload;
    try {
      const sent = Date.now();
      const sentPerf = performance.now();
      const res = await api({
        ...(locationId ? { location: locationId } : { place }),
        place,
        code: code || "",
        mode,
        state: playerState(),
        cut: payload,
        target: "", // Never send legacy instant-cut target
        join: !joined,
        rematch: !!input.rematch,
      });
      // Do not touch shared input flags after this engine instance was torn
      // down (a rematch click mounts the next engine on the same input object).
      if (disposed || input.done) return;
      input.rematch = false;
      if (res.storage) storageMode = res.storage;
      const recvPerf = performance.now();
      const rtt = Math.max(0, recvPerf - sentPerf);
      joined = online = true;
      offset = res.now - (sent + Date.now()) / 2;
      if (
        clockSync.perfAt === 0 ||
        rtt <= clockSync.bestRtt * 1.35 ||
        recvPerf - clockSync.perfAt > 10000
      ) {
        clockSync = {
          serverNow: res.now + rtt * 0.5,
          perfAt: recvPerf,
          bestRtt: Math.min(rtt, clockSync.bestRtt * 1.05),
        };
      }
      if (res.matchClock) {
        serverClock = res.matchClock;
        // Adopt the server's authoritative clock reading so the match
        // timer is derived from the server's start/end timestamps for
        // every client, not from each device's own drift-prone
        // RTT estimate.
        if (Number.isFinite(res.matchClock.serverNow)) {
          clockSync.serverNow = res.matchClock.serverNow;
          clockSync.perfAt = performance.now();
        }
      }
      if (res.matchResult) {
        matchResult = res.matchResult;
      } else if (
        matchResult &&
        serverClock &&
        matchResult.matchId !== serverClock.matchId
      ) {
        matchResult = null;
      }
      peers = (res.others || []).map((v) => ({
        ...v,
        name: v.displayName || v.name,
      }));
      score = res.you?.score ?? score;
      if (res.you && typeof res.you.coins === "number") myCoins = res.you.coins;
      if (res.roomMeta) roomMeta = res.roomMeta;

      // Practice bot counter-cut warning: stays in sync with the server's
      // BOT_PRESSURE_MS timer so a self-cut is never a silent surprise.
      const pressureAt = res.you?.state?.pressure || 0;
      const pressureAge = pressureAt > 0 ? res.now - pressureAt : -1;
      const relaunching =
        res.you?.cut > 0 && res.now - res.you.cut < 4900;
      if (
        !code &&
        mode !== 4 &&
        peers.length === 0 &&
        !res.hit &&
        !relaunching &&
        pressureAge > COMBAT_CONFIG.BOT_PRESSURE_WARN_MS
      ) {
        const secsLeft = Math.max(
          1,
          Math.ceil((COMBAT_CONFIG.BOT_PRESSURE_MS - pressureAge) / 1000),
        );
        show(
          `Raju is sawing your line! Cross & hold X or break away (${secsLeft}s)`,
          1.0,
          true,
        );
      }

      if (!finished && res.you) {
        ranking = [...peers, res.you]
          .filter((v) => !v.state?.watch)
          .sort((a, b) => (b.score || 0) - (a.score || 0))
          .map((v) => ({ ...v, name: v.displayName || v.name }));
      }

      const approved = applyServerResult(combat, {
        t,
        hit: !!res.hit,
        target: payload?.target || combat.targetId,
        cutState: res.cutState,
      });

      if (approved) {
        hitAt = t;
        snapRival(rivals.get(payload?.target || combat.targetId));
        sound.event("win");
        show("KAI PO CHE!   +100", 2.4);
      } else if (res.cutState?.status === "rejected" && payload?.action === "hold") {
        sound.event("fail");
        show(combat.message || "Cut failed", 1.2);
      }

      if (
        !spectator &&
        res.you?.cut > 0 &&
        res.now - res.you.cut < 4900 &&
        t - lostAt > 5
      ) {
        lostAt = t;
        if ([0, 3, 4].includes(mode)) {
          botScores.bot0 = (botScores.bot0 || 0) + 100;
        }
        self.origin = new V(...phys.k);
        focusKitePos = self.origin.clone();
        focusKiteUntil = t + 1.0;
        camCtrl.triggerCinematic({
          target: self.origin,
          duration: 1.0,
          reason: "lost",
          now: t,
        });
        camCtrl.addTrauma(0.55);
        sound.event("fail");
        show("Patang cut! Relaunching…", 4.9);
      }

      for (const v of peers) {
        if (v.cut > 0 && res.now - v.cut < 4600) {
          snapRival(rivals.get(v.id));
        }
      }
    } catch (err) {
      if (disposed || input.done) return;
      online = false;
      const codeName = err?.code || "";
      if (
        codeName.startsWith("ROOM_") ||
        codeName === "LOCATION_UNAVAILABLE" ||
        codeName === "INVALID_MODE"
      ) {
        roomFailure = err?.message || "This room is no longer available.";
        show(roomFailure, 6, true);
        update({ fatalError: roomFailure });
      }
    } finally {
      busy = false;
      if (pendingCutSync && !disposed && !input.done && !finished) {
        pendingCutSync = false;
        sync(lastCutPayload);
      }
    }
  }

  const tmp = new V();
  const pVec = new V();
  const kVec = new V();
  const contactVec = new V();
  const rivalKiteVec = new V();

  function fall(obj, age, windSpeed) {
    const a = age < 0.85 ? age * 0.45 : age - 0.47;
    if (!obj.origin) obj.origin = obj.kite.position.clone();
    obj.kite.position
      .copy(obj.origin)
      .add(
        tmp.set(
          a * windSpeed * 0.29,
          1.4 * Math.sin(a * 3) - a * a * 1.55,
          a * 1.4,
        ),
      );
    obj.kite.rotation.z = a * 4.7;
    obj.kite.rotation.x = Math.sin(a * 3) * 1.55;
  }

  function loop(now) {
    if (input.done) return;
    raf = requestAnimationFrame(loop);

    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (input.pause || finished || roomFailure) {
      input.lastFrame = now;
      return;
    }

    t += Math.min(0.5, (now - (input.lastFrame || now)) / 1000);
    input.lastFrame = now;

    const nowMs = getServerNowMs();
    const loss = t - lostAt < 5 ? t - lostAt : 0;

    // Authoritative server-clock end-of-round finish check (immune to device clock skew)
    const serverTimeRemainingSec =
      serverClock && serverClock.endAt > 0
        ? Math.max(0, (serverClock.endAt - nowMs) / 1000)
        : roundDur > 0
          ? Math.max(0, roundDur - t)
          : t;
    const serverMatchEnded =
      (serverClock && serverClock.status === "finished") ||
      (serverClock && serverClock.endAt > 0 && nowMs >= serverClock.endAt);

    if (roundDur > 0 && !spectator && (serverMatchEnded || (!online && t >= roundDur))) {
      // Online matches always finish from the server's frozen, authoritative
      // result. Never derive a winner from local or stale peer state.
      const authoritative =
        online && serverClock
          ? matchResult && matchResult.matchId === serverClock.matchId
            ? matchResult
            : null
          : null;

      if (online && !authoritative) {
        // Poll at the normal sync cadence until the frozen result arrives.
        if (now > next && !busy) {
          next = now + 240;
          sync();
          update({ time: 0 });
        }
        input.lastFrame = now;
        return;
      }

      let finalRanking;
      let tie = false;
      if (authoritative) {
        tie = !!authoritative.isTie;
        finalRanking = authoritative.standings.map((s) => ({
          id: s.id,
          name: s.name,
          score: s.score || 0,
          isMe: !!s.isMe,
          isBot: !!s.isBot,
        }));
        champ = tie
          ? "Match Drawn"
          : authoritative.winnerName || finalRanking[0]?.name || "No winner";
        isWinner =
          !tie &&
          authoritative.youAreWinner === true &&
          authoritative.winnerId === me.id;
      } else {
        // Offline practice fallback only (no server was reached).
        finalRanking = [
          { id: me.id || "me", name: me.displayName || me.name, score, isMe: true },
          ...peers
            .filter((q) => !q.state?.watch)
            .map((q) => ({
              id: q.id,
              name: q.displayName || q.name,
              score: q.score || 0,
            })),
        ];
        const activeHumanPeers = peers.filter((q) => !q.state?.watch);
        if (!code && mode !== 4 && activeHumanPeers.length === 0 && [0, 3].includes(mode)) {
          finalRanking.push({
            id: "bot0",
            name: "Raju • BOT",
            score: botScores.bot0 || 0,
            isBot: true,
          });
        }
        if (!code && mode !== 4 && activeHumanPeers.length === 0 && mode === 3) {
          finalRanking.push({
            id: "bot1",
            name: "Neha • BOT",
            score: botScores.bot1 || 0,
            isBot: true,
          });
        }
        finalRanking.sort((a, b) => b.score - a.score);
        tie =
          finalRanking.length > 1 &&
          finalRanking[0].score === finalRanking[1].score;
        champ = tie ? "Match Drawn" : finalRanking[0]?.name || me.name;
        isWinner = !tie && !!finalRanking[0]?.isMe;
      }
      finished = true;
      tieResult = tie;
      ranking = finalRanking;
      finalResult = authoritative || null;
      const coinsEarned = authoritative
        ? authoritative.yourCoinsEarned || 0
        : 0;
      const youWon = authoritative ? isWinner : !tie && !!finalRanking[0]?.isMe;
      isWinner = youWon;
      sound.event(youWon ? "win" : "fail");
      update({
        finished: true,
        score,
        ranking,
        champ,
        isWinner: youWon,
        isTie: tie,
        noContest: !!authoritative?.noContest,
        yourCoinsEarned: coinsEarned,
        coins: myCoins,
        matchId: authoritative?.matchId || serverClock?.matchId || "",
        matchResult: authoritative || null,
        roomMeta,
        locationName: roomMeta?.locationName || locationName || "",
        storageMode,
        time: 0,
      });
      return;
    }

    const keys = input.keys;
    const held = (c) => (keys.has(c) ? 1 : 0);
    const once = (c) => {
      if (!input.tap.has(c)) return false;
      input.tap.delete(c);
      return true;
    };

    // Camera mode cycling (C key or explicit HUD button selection)
    if (input.requestedCameraMode) {
      focusKitePos = null;
      focusKiteUntil = 0;
      camCtrl.setMode(input.requestedCameraMode);
      input.requestedCameraMode = null;
      show(`Camera: ${CAMERA_MODE_LABELS[camCtrl.getMode()] || camCtrl.getMode()}`, 1.4);
    } else if (once("KeyC")) {
      focusKitePos = null;
      focusKiteUntil = 0;
      const nextMode = camCtrl.cycleMode();
      show(`Camera: ${CAMERA_MODE_LABELS[nextMode] || nextMode}`, 1.4);
    }

    // Feed look / wheel deltas into camera controller
    const wheelDelta = input.wheel || 0;
    input.wheel = 0;
    camCtrl.addInput({ dx: input.dx, dy: input.dy, wheel: wheelDelta });
    input.dx = input.dy = 0;

    // Interactions (stairs / tank updraft / wave)
    const jumpPressed = once("Space");
    if (!spectator && once("KeyE")) {
      const [rx, , rz, rw, rd] = phys.roof;
      const left = rx - rw / 2;
      const right = rx + rw / 2;
      const back = rz + rd / 2;
      const front = rz - rd / 2;
      if (Math.hypot(phys.p[0] - right + 1.5, phys.p[2] - back + 3) < 2.6) {
        phys.roofIndex = (phys.roofIndex + 1) % roofs.length;
        phys.roof = roofs[phys.roofIndex];
        phys.p[0] = phys.roof[0];
        phys.p[1] = phys.roof[1];
        phys.p[2] = phys.roof[2];
        phys.vel[0] = phys.vel[1] = phys.vel[2] = 0;
        show("Stairs • " + phys.roof[5]);
      } else if (phys.p[0] < left + 3.6 && phys.p[2] < front + 3.5) {
        phys.height = 0.95;
        show("Tank updraft • extra lift!");
      } else if (phys.p[0] < left + 3.3 && phys.p[2] > back - 3.3) {
        input.wave = Date.now() + 2500;
        show("Waving from the terrace!");
      } else {
        show("Walk to the blue stair door or tank");
      }
    }
    if (once("KeyF")) input.wave = Date.now() + 2500;

    // Stair prompt hint
    if (!spectator && t >= until) {
      const [rx, , rz, rw, rd] = phys.roof;
      const right = rx + rw / 2;
      const back = rz + rd / 2;
      if (Math.hypot(phys.p[0] - right + 1.5, phys.p[2] - back + 3) < 2.6) {
        show("E / Use • stairs to " + roofs[(phys.roofIndex + 1) % roofs.length][5], 0.25);
      }
    }

    // Step fixed-timestep physics
    const reel = held("KeyQ") - held("KeyR");
    stepPhysics(
      phys,
      {
        moveX: held("KeyD") - held("KeyA") + input.walk.x,
        moveZ: held("KeyS") - held("KeyW") + input.walk.y,
        running: held("ShiftLeft") || held("ShiftRight") || input.walk.run,
        yaw: camCtrl.getYaw(),
        jumpPressed,
        droneVert: held("Space") - held("KeyQ"),
        reel,
        wheelDelta: spectator ? 0 : wheelDelta,
        steerX: held("ArrowRight") - held("ArrowLeft") + input.steer.x,
        steerY: held("ArrowUp") - held("ArrowDown") - input.steer.y,
      },
      dt,
      {
        roofs,
        spectator,
        isLightKite: me.style.kite % 2 === 1,
        simTime: t,
      },
    );

    // Sync player pilot & kite transforms
    pVec.fromArray(phys.p);
    kVec.fromArray(phys.k);

    self.body.position.copy(pVec);
    self.body.visible = !spectator && camCtrl.getMode() !== "kite";
    self.body.rotation.y = -phys.side;

    self.kite.position.copy(kVec);
    self.kite.rotation.set(phys.kitePitch, phys.kiteYaw, phys.kiteRoll);
    if (loss) fall(self, loss, phys.wind);

    // Gather active rivals + bots (never add bots in multiplayer rooms or when human peers are present)
    const candidates = peers.filter((q) => !q.state?.watch);
    const allowBots = !spectator && !code && mode !== 4 && candidates.length === 0;
    if (allowBots && [0, 3].includes(mode)) candidates.push(bot(0, nowMs));
    if (allowBots && mode === 3) candidates.push(bot(1, nowMs));

    for (const [id, v] of rivals) {
      if (!candidates.find((o) => o.id === id)) {
        v.model.dispose();
        rivals.delete(id);
      }
    }

    const combatRivals = [];
    const labels = [];

    for (const v of candidates) {
      let r = rivals.get(v.id);
      if (!r) {
        r = {
          model: createPilot(scene, v.style, {
            isOpponent: true,
            segments: 30,
            outfits,
          }),
          loss: -8,
        };
        r.model.body.position.fromArray(v.state.p);
        r.model.kite.position.fromArray(v.state.k);
        rivals.set(v.id, r);
      }
      const m = r.model;
      const l = t - r.loss < 5 ? t - r.loss : 0;

      const bodySpeed = m.body.position.distanceTo(tmp.fromArray(v.state.p));
      m.body.position.lerp(tmp, Math.min(1, dt * 11));
      m.body.rotation.y = Math.atan2(
        v.state.p[0] - v.state.k[0],
        v.state.p[2] - v.state.k[2],
      );

      if (l) {
        fall(m, l, phys.wind);
      } else {
        m.kite.position.lerp(tmp.fromArray(v.state.k), Math.min(1, dt * 10));
        m.kite.rotation.set(0, 0, 0.28 * Math.sin(t * 2 + r.loss));
      }

      combatRivals.push({
        id: v.id,
        name: v.name,
        fallen: l > 0,
        state: {
          p: m.body.position.toArray(),
          k: m.kite.position.toArray(),
        },
        _model: m,
        _bodySpeed: bodySpeed,
        _loss: l,
        _wave: v.state.wave || nowMs - v.lastHit < 1600,
      });

      labels.push([v.name, m.kite.position, v.state.msg]);
    }

    // Step explicit cutting state machine (HOLD X / K / Enter)
    const holdCut =
      keys.has("KeyX") || keys.has("KeyK") || keys.has("Enter");
    const justPressedCut = once("KeyX") || once("KeyK") || once("Enter");

    const combatEv = stepCombat(combat, {
      t,
      dt,
      playerState: playerState(),
      rivals: combatRivals,
      holdCut,
      justPressedCut,
      spectator,
      lost: loss > 0,
      online,
      freeFlight,
    });

    lastCutPayload = combatEv.cutPayload;

    if (combatEv.enteredContact && !wasContact) {
      sound.event("cut-ready");
    }
    wasContact =
      combat.state === CUT_STATES.THREAD_CONTACT ||
      combat.state === CUT_STATES.CUTTING;

    if (combat.closestKiteDist < 9 && !near) sound.event("near");
    near = combat.closestKiteDist < 11;

    if (combatEv.failedReason) {
      sound.event("fail");
      show(combat.message || "Cut failed", 1.1);
    }

    if (combatEv.localCutApproved) {
      applyLocalCut(combat.targetId);
    } else if (combatEv.requestServerCut) {
      if (busy) {
        pendingCutSync = true;
      } else {
        pendingCutSync = false;
        sync(combatEv.cutPayload);
      }
    }

    // Send faster sync ticks while actively cutting so server tracks hold elapsed accurately
    const syncInterval = combat.state === CUT_STATES.CUTTING ? 140 : 240;
    if (now > next && !busy) {
      next = now + syncInterval;
      sync(combatEv.cutPayload);
    }

    // Release the cut/loss cinematic focus once its short beat has played so the
    // camera returns to the player-selected mode instead of sticking forever.
    if (focusKitePos && t >= focusKiteUntil) {
      focusKitePos = null;
      camCtrl.clearCinematic();
    }

    // Update camera BEFORE thread ribbons so billboarded threads face the exact camera
    const activeRivalEntry = combatRivals.find((r) => r.id === combat.targetId);
    const rivalKiteForCam = activeRivalEntry
      ? rivalKiteVec.copy(activeRivalEntry._model.kite.position)
      : null;
    const contactPtForCam = combat.contactPoint
      ? contactVec.fromArray(combat.contactPoint)
      : null;

    const camState = camCtrl.update(dt, {
      time: t,
      playerPos: pVec,
      kitePos: self.kite.position,
      rivalKitePos: rivalKiteForCam,
      contactPoint: contactPtForCam,
      roof: phys.roof,
      side: phys.side,
      elev: phys.elev,
      reel,
      ready: combat.state === CUT_STATES.THREAD_CONTACT || combat.state === CUT_STATES.CUTTING,
      cutState: combat.state,
      spectator,
      focusKitePos,
    });

    // Update player & opponent pilot animations and crisp world-space threads.
    // Pass canonical CUT_STATES values so thread contact/cutting/cut-success
    // highlighting in models.js actually activates.
    self.fly(t, phys.moveLen, t - hitAt < 1.6 || input.wave > Date.now(), loss, phys.sag, {
      cutState: combat.state,
      contactProgress: combat.progress,
      cameraPos: cam.position,
      reelRate: reel,
      isOpponent: false,
    });

    for (const cr of combatRivals) {
      const isTarget = cr.id === combat.targetId;
      cr._model.fly(t, Math.min(cr._bodySpeed * 4, 1), cr._wave, cr._loss, 1.45, {
        cutState: isTarget ? combat.state : CUT_STATES.IDLE,
        contactProgress: isTarget ? combat.progress : 0,
        cameraPos: cam.position,
        isOpponent: true,
      });
    }

    // Contact crossing highlight sparks
    sparks.update({
      active:
        combat.state === CUT_STATES.THREAD_CONTACT ||
        combat.state === CUT_STATES.CUTTING,
      point: contactPtForCam,
      intensity:
        combat.state === CUT_STATES.CUTTING
          ? 0.75 + combat.progress * 0.65
          : 0.45,
      time: t,
    });

    if (sky) sky.position.copy(cam.position);
    animate(t);
    renderer.render(scene, cam);

    // Throttled HUD snapshot push
    if (now - stamp > 80) {
      stamp = now;
      const cutReady =
        combat.state === CUT_STATES.THREAD_CONTACT ||
        combat.state === CUT_STATES.CUTTING;
      update({
        ready: cutReady,
        online,
        score,
        wind: phys.wind,
        len: phys.len,
        tension: phys.tension,
        cutState: combat.state,
        cutBadge: getCutBadgeLabel(combat),
        cutProgress: combat.progress,
        cutReason: combat.reason,
        cutMessage: combat.message,
        cameraMode: camState.mode,
        cameraLabel: camState.label,
        cameraModes: CAMERA_MODES,
        cameraLabels: CAMERA_MODE_LABELS,
        warning: noticeWarn && t < until,
        closest: combat.closestKiteDist,
        closestThread: combat.closestThreadDist,
        labels: labels
          .map(([name, v, msg]) => {
            const q = v.clone().project(cam);
            return { name, msg, x: 50 + 50 * q.x, y: 50 - 50 * q.y, z: q.z };
          })
          .filter((l) => l.z < 1 && l.z > 0),
        count: peers.length,
        peers,
        ranking,
        champ,
        isWinner,
        isTie: tieResult,
        noContest: !!finalResult?.noContest,
        yourCoinsEarned: finalResult?.yourCoinsEarned || 0,
        coins: myCoins,
        roomMeta,
        locationName: roomMeta?.locationName || locationName || "",
        storageMode,
        fatalError: roomFailure,
        finished,
        roof: phys.roofIndex,
        x: phys.p[0],
        z: phys.p[2],
        angle: camState.angle,
        notice: t < until ? notice : "",
        time: roundDur > 0 ? serverTimeRemainingSec : t,
        matchId: serverClock?.matchId || "",
        clockRttMs: Number.isFinite(clockSync.bestRtt) ? Math.round(clockSync.bestRtt) : 0,
        distance: pVec.distanceTo(kVec),
        cooldown: Math.max(0, combat.cooldownUntil - t),
        data,
      });
    }

    frame++;
    fpsTime += dt;
    if (frame === 90) {
      if (fpsTime > 3 && ratio > 0.8) {
        ratio *= 0.82;
        resize();
      }
      frame = fpsTime = 0;
    }
  }

  // Read-only QA/debug snapshot (no mutation hooks): lets automated browser tests
  // assert thread visibility, cut state machine transitions and camera recovery.
  const debugToken = Symbol("npl-debug");
  globalThis.__NPL_DEBUG__ = {
    token: debugToken,
    snapshot: () => ({
      mode,
      place,
      code,
      locationId: locationId || "",
      locationName: roomMeta?.locationName || locationName || "",
      roomMeta,
      fatalError: roomFailure,
      finishedResult: finalResult
        ? {
            matchId: finalResult.matchId,
            winnerId: finalResult.winnerId,
            winnerName: finalResult.winnerName,
            isTie: finalResult.isTie,
            noContest: !!finalResult.noContest,
            youAreWinner: !!finalResult.youAreWinner,
            yourCoinsEarned: finalResult.yourCoinsEarned || 0,
          }
        : null,
      spectator,
      freeFlight,
      matchId: serverClock?.matchId || "",
      serverRemainingMs:
        serverClock && serverClock.endAt > 0
          ? Math.max(0, Math.round(serverClock.endAt - getServerNowMs()))
          : null,
      clockRttMs: Number.isFinite(clockSync.bestRtt) ? Math.round(clockSync.bestRtt) : null,
      t: Number(t.toFixed(2)),
      finished,
      online,
      joined,
      score,
      roundDur,
      timeLeft: Math.max(0, Math.round(roundDur - t)),
      cutState: combat.state,
      cutProgress: Number(combat.progress.toFixed(3)),
      cutReason: combat.reason,
      cutMessage: combat.message,
      cutBadge: getCutBadgeLabel(combat),
      cutAttempts: combat.cutAttempts,
      cutSuccesses: combat.cutSuccesses,
      targetId: combat.targetId,
      closestKiteDist: Number.isFinite(combat.closestKiteDist)
        ? Number(combat.closestKiteDist.toFixed(2))
        : null,
      closestThreadDist: Number.isFinite(combat.closestThreadDist)
        ? Number(combat.closestThreadDist.toFixed(2))
        : null,
      cameraMode: camCtrl.getMode(),
      cameraState: camCtrl.getState(),
      roof: phys.roofIndex,
      player: phys.p.map((n) => Number(n.toFixed(2))),
      kite: phys.k.map((n) => Number(n.toFixed(2))),
      tension: Math.round(phys.tension),
      len: Math.round(phys.len),
      wind: Number(phys.wind.toFixed(1)),
      peers: peers.map((q) => ({
        id: q.id,
        name: q.name,
        score: q.score || 0,
        watch: !!q.state?.watch,
      })),
      notice: t < until ? notice : "",
      warning: noticeWarn && t < until,
      threads: [
        describeThread("self", false, self.threadVisual),
        ...Array.from(rivals.entries()).map(([id, r]) =>
          describeThread(id, true, r.model.threadVisual),
        ),
      ],
    }),
  };

  raf = requestAnimationFrame(loop);

  input.destroy = () => {
    disposed = true;
    cancelAnimationFrame(raf);
    if (globalThis.__NPL_DEBUG__?.token === debugToken) {
      delete globalThis.__NPL_DEBUG__;
    }
    window.removeEventListener("resize", resize);
    world.dispose?.();
    self.dispose();
    sparks.dispose();
    for (const [, r] of rivals) r.model.dispose();
    rivals.clear();
    scene.traverse((m) => {
      m.geometry?.dispose();
      m.material?.map?.dispose();
      m.material?.dispose();
      if (m.isInstancedMesh) m.dispose();
    });
    renderer.dispose();
    renderer.domElement.remove();
  };
}
