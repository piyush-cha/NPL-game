import { COMBAT_CONFIG, checkThreadContact } from "./rules.js";

export const CUT_STATES = {
  IDLE: "IDLE",
  SEARCHING: "SEARCHING",
  THREAD_CONTACT: "THREAD_CONTACT",
  CUTTING: "CUTTING",
  CUT_SUCCESS: "CUT_SUCCESS",
  CUT_FAILED: "CUT_FAILED",
};

const REASON_TEXT = {
  NO_TARGET: "No rival in sky",
  TOO_FAR: "Too far — cross threads",
  PARALLEL: "Steer to cross at an angle",
  LOW_TENSION: "Tension too low — reel in (Q)",
  NEAR_HAND: "Cross further up the thread",
  RELEASED: "Hold X until bar fills",
  CONTACT_LOST: "Thread contact lost",
  REJECTED: "Cut rejected by server",
  COOLDOWN: "Re-tensioning manjha…",
  RELAUNCHING: "Relaunching your patang…",
  TARGET_IMMUNE: "Rival is relaunching",
  TARGET_UNAVAILABLE: "Rival unavailable",
  MOVED_TOO_FAST: "Signal unstable — hold steady",
  NOT_CROSSING: "Thread contact lost",
  INSTANT_CUT_BLOCKED: "Taps don't cut — hold X until the bar fills",
};

function reasonText(reason) {
  if (!reason) return REASON_TEXT.REJECTED;
  return (
    REASON_TEXT[reason] ||
    REASON_TEXT[String(reason).toUpperCase().replace(/-/g, "_")] ||
    "Cut failed — try again"
  );
}

export function createCombatState() {
  return {
    state: CUT_STATES.IDLE,
    targetId: "",
    progress: 0, // 0..1 sustained cutting progress
    contact: null, // latest checkThreadContact result for active/best target
    contactPoint: null, // [x,y,z] world point for highlight & camera
    closestKiteDist: Infinity,
    closestThreadDist: Infinity,
    cooldownUntil: 0, // seconds (sim time)
    failUntil: 0, // seconds (sim time)
    resultUntil: 0, // seconds (sim time) to display CUT_SUCCESS / CUT_FAILED
    reason: "",
    message: "",
    lastCutAction: "none",
    waitingServer: false,
    cutAttempts: 0,
    cutSuccesses: 0,
  };
}

/**
 * Steps the explicit cutting state machine:
 * IDLE -> SEARCHING -> THREAD_CONTACT -> CUTTING -> CUT_SUCCESS / CUT_FAILED
 *
 * Pressing X NEVER instantly cuts a kite!
 */
export function stepCombat(combat, params) {
  const {
    t,
    dt,
    playerState,
    rivals,
    holdCut,
    justPressedCut,
    spectator,
    lost,
    online,
    freeFlight,
    config = COMBAT_CONFIG,
  } = params;

  const events = {
    requestServerCut: false,
    localCutApproved: false,
    cutPayload: {
      action: "none",
      target: "",
      progress: 0,
      tension: playerState.tension || 50,
      contactPoint: null,
    },
    enteredContact: false,
    failedReason: "",
  };

  if (spectator || lost || freeFlight) {
    combat.state = CUT_STATES.IDLE;
    combat.targetId = "";
    combat.progress = 0;
    combat.contact = null;
    combat.contactPoint = null;
    combat.reason = "";
    combat.message = lost ? "Relaunching…" : "";
    combat.waitingServer = false;
    combat.lastCutAction = "none";
    return events;
  }

  // Evaluate 3D thread crossing against all active rivals
  let bestTarget = "";
  let bestContact = null;
  let closestKiteDist = Infinity;
  let closestThreadDist = Infinity;

  for (const r of rivals) {
    if (r.fallen) continue;
    const c = checkThreadContact(playerState, r.state, config);
    if (c.kiteDistance < closestKiteDist) closestKiteDist = c.kiteDistance;
    if (c.distance < closestThreadDist) closestThreadDist = c.distance;

    if (!bestContact) {
      bestTarget = r.id;
      bestContact = c;
    } else if (c.contact && !bestContact.contact) {
      bestTarget = r.id;
      bestContact = c;
    } else if (c.contact === bestContact.contact && c.distance < bestContact.distance) {
      bestTarget = r.id;
      bestContact = c;
    }
  }

  combat.closestKiteDist = closestKiteDist;
  combat.closestThreadDist = closestThreadDist;

  // Keep post-cut cooldown / success badge briefly
  if (t < combat.cooldownUntil) {
    if (combat.state !== CUT_STATES.CUT_SUCCESS) {
      combat.state = CUT_STATES.IDLE;
      combat.message = REASON_TEXT.COOLDOWN;
    }
    combat.progress = 0;
    combat.waitingServer = false;
    return events;
  }

  // Brief anti-spam cooldown after a failed cut attempt
  if (t < combat.failUntil && combat.state === CUT_STATES.CUT_FAILED) {
    combat.progress = Math.max(0, combat.progress - dt * 2.5);
    return events;
  }

  // If waiting on server approval at progress === 1, hold state briefly
  if (combat.waitingServer) {
    if (t > combat.resultUntil) {
      combat.waitingServer = false;
      combat.state = CUT_STATES.CUT_FAILED;
      combat.reason = "REJECTED";
      combat.message = REASON_TEXT.REJECTED;
      combat.failUntil = t + config.FAIL_COOLDOWN_MS / 1000;
      combat.progress = 0;
    } else {
      events.cutPayload = {
        action: "hold",
        target: combat.targetId,
        progress: 1,
        tension: playerState.tension || 50,
        contactPoint: combat.contactPoint,
      };
    }
    return events;
  }

  const prevState = combat.state;
  const prevTargetId = combat.targetId;
  const hasContact = !!(bestContact && bestContact.contact);
  const inSearchRange = !!(bestContact && bestContact.inRange);

  combat.contact = bestContact;
  combat.contactPoint = bestContact?.point || null;
  combat.targetId = hasContact ? bestTarget : inSearchRange ? bestTarget : "";

  if (!hasContact) {
    const reason = bestContact?.reason || "NO_TARGET";
    if (prevState === CUT_STATES.CUTTING) {
      combat.state = CUT_STATES.CUT_FAILED;
      combat.reason = "CONTACT_LOST";
      combat.message = REASON_TEXT.CONTACT_LOST;
      combat.failUntil = t + config.FAIL_COOLDOWN_MS / 1000;
      combat.progress = 0;
      events.failedReason = "CONTACT_LOST";
      events.cutPayload = {
        action: "cancel",
        target: combat.targetId,
        progress: 0,
        tension: playerState.tension || 50,
        contactPoint: null,
      };
      return events;
    }

    if (justPressedCut) {
      combat.cutAttempts++;
      combat.state = CUT_STATES.CUT_FAILED;
      combat.reason = reason;
      combat.message = REASON_TEXT[reason] || REASON_TEXT.TOO_FAR;
      combat.failUntil = t + config.FAIL_COOLDOWN_MS / 1000;
      combat.progress = 0;
      events.failedReason = reason;
      return events;
    }

    combat.progress = Math.max(0, combat.progress - dt * 1.8);
    combat.state = inSearchRange ? CUT_STATES.SEARCHING : CUT_STATES.IDLE;
    combat.reason = reason;
    combat.message = inSearchRange ? REASON_TEXT[reason] || "" : "";
    return events;
  }

  // Valid thread contact exists!
  if (prevState !== CUT_STATES.THREAD_CONTACT && prevState !== CUT_STATES.CUTTING) {
    events.enteredContact = true;
  }

  if (holdCut) {
    // Switching rivals mid-cut must restart progress (server sessions are per-target).
    const targetChanged =
      prevState === CUT_STATES.CUTTING && prevTargetId !== bestTarget;
    if (targetChanged) combat.progress = 0;
    const isStart = prevState !== CUT_STATES.CUTTING || targetChanged;
    combat.state = CUT_STATES.CUTTING;
    combat.reason = "";
    // Cut speed scales modestly with crossing angle (ideal near 45-90°) and tension
    const angleDeg = Math.max(0, bestContact.angleDeg || 0);
    const angleFactor = 0.8 + 0.4 * Math.min(1, angleDeg / 65);
    const tensionFactor = 0.85 + 0.35 * Math.min(1, (playerState.tension || 50) / 85);
    const cutSpeed = (angleFactor * tensionFactor) / config.CLIENT_CUT_DURATION_SEC;

    combat.progress = Math.min(1, combat.progress + dt * cutSpeed);
    combat.message =
      combat.progress < 0.99
        ? `Cutting… ${Math.round(combat.progress * 100)}%`
        : "Confirming cut…";

    const action = isStart ? "start" : "hold";
    combat.lastCutAction = action;
    events.cutPayload = {
      action,
      target: bestTarget,
      progress: Number(combat.progress.toFixed(3)),
      tension: Math.round(playerState.tension || 50),
      contactPoint: bestContact.point,
    };

    if (combat.progress >= 1) {
      combat.cutAttempts++;
      const isBot = bestTarget.startsWith("bot");
      if (online) {
        combat.waitingServer = true;
        combat.resultUntil = t + 1.4;
        events.requestServerCut = true;
      } else if (isBot) {
        combat.state = CUT_STATES.CUT_SUCCESS;
        combat.cutSuccesses++;
        combat.cooldownUntil = t + config.CUT_COOLDOWN_MS / 1000;
        combat.resultUntil = t + 2.0;
        combat.progress = 1;
        combat.message = "KAI PO CHE! +100";
        events.localCutApproved = true;
      } else {
        combat.state = CUT_STATES.CUT_FAILED;
        combat.reason = "REJECTED";
        combat.message = "Connecting to server…";
        combat.failUntil = t + config.FAIL_COOLDOWN_MS / 1000;
        combat.progress = 0;
      }
    }
    return events;
  }

  // Player released X while in contact
  if (prevState === CUT_STATES.CUTTING && combat.progress > 0.08) {
    combat.state = CUT_STATES.CUT_FAILED;
    combat.reason = "RELEASED";
    combat.message = REASON_TEXT.RELEASED;
    combat.failUntil = t + 0.35;
    combat.progress = 0;
    events.cutPayload = {
      action: "cancel",
      target: bestTarget,
      progress: 0,
      tension: Math.round(playerState.tension || 50),
      contactPoint: null,
    };
    return events;
  }

  combat.state = CUT_STATES.THREAD_CONTACT;
  combat.progress = Math.max(0, combat.progress - dt * 1.4);
  combat.reason = "";
  combat.message = "Thread contact! Hold X to cut";
  combat.lastCutAction = "none";
  return events;
}

/**
 * Applies server-authoritative cut decision from `/api/play`.
 */
export function applyServerResult(combat, { t, hit, target, cutState, config = COMBAT_CONFIG }) {
  if (hit) {
    combat.waitingServer = false;
    combat.state = CUT_STATES.CUT_SUCCESS;
    combat.targetId = target || combat.targetId;
    combat.cutSuccesses++;
    combat.progress = 1;
    combat.cooldownUntil = t + config.CUT_COOLDOWN_MS / 1000;
    combat.resultUntil = t + 2.0;
    combat.reason = "";
    combat.message = "KAI PO CHE! +100";
    return true;
  }
  if (
    (cutState?.status === "rejected" || cutState?.status === "contact") &&
    combat.waitingServer
  ) {
    combat.waitingServer = false;
    combat.state = CUT_STATES.CUT_FAILED;
    combat.reason =
      cutState.reason || (cutState.status === "contact" ? "CONTACT_LOST" : "REJECTED");
    combat.message = reasonText(combat.reason);
    combat.failUntil = t + config.FAIL_COOLDOWN_MS / 1000;
    combat.progress = 0;
    return false;
  }
  return false;
}

export function getCutBadgeLabel(combat) {
  if (!combat) return "IDLE";
  switch (combat.state) {
    case CUT_STATES.THREAD_CONTACT:
      return "THREAD CONTACT";
    case CUT_STATES.CUTTING:
      return "CUTTING";
    case CUT_STATES.CUT_SUCCESS:
      return "KAI PO CHE";
    case CUT_STATES.CUT_FAILED:
      return combat.reason === "TOO_FAR" ? "TOO FAR" : "CUT FAILED";
    case CUT_STATES.SEARCHING:
      return "SEARCHING";
    default:
      return "IDLE";
  }
}
