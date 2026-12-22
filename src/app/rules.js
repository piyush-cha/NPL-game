import { BUILTIN_LOCATIONS } from "./locations.js";

// Legacy tuple view of the built-in registry, kept so existing code and tests
// that index `places[place]` continue to work. New code should use the full
// registry from /api/play (action: "locations").
export const places = BUILTIN_LOCATIONS.map((l) => [l.name, l.lat, l.lng, l.landmarkLabel]);
export const modes = [
  ["Kite Battle", "90s duel • highest score wins & hits the leaderboard."],
  ["Free Flight", "Ride the wind without attacks or timer."],
  ["Multiplayer Rooftop", "120s room battle • players duel for top spot."],
  ["Makar Sankranti Festival", "120s festival sky with two rooftop rivals."],
  ["Time Attack", "Score as many cuts as possible in 90 seconds."],
  ["Tournament", "Live 3-minute rounds • highest player score wins."],
  [
    "Nagpur Exploration",
    "Tour the district by drone. Drag to look, WASD to move.",
  ],
];
export const roundDurations = [90, 0, 120, 120, 90, 180, 0];
export const roofs = [
  [0.9, 13, -1.3, 12, 10, "Sun Terrace"],
  [15.3, 13, -2.3, 12, 10, "Tank House"],
  [14, 11, 9.4, 17, 8, "Marigold Terrace"],
];
export const outfits = ["#079ca5", "#b12e59", "#f26825", "#434ade", "#ffbe29"];
export const patterns = [
  "Surya Patang",
  "Neel Guddi",
  "Gulabi Patang",
  "Royal Guddi",
];
export function bot(i, t) {
  let s = t / 1000;
  return {
    id: "bot" + i,
    name: (i ? "Neha" : "Raju") + " • BOT",
    style: { color: i + 1, kite: i + 1, female: i },
    state: {
      p: roofs[i + 1].slice(0, 3),
      k: [
        3 + 9 * Math.sin(s * 0.43 + i * 2.8),
        30 + 5.5 * Math.sin(s * 0.35 + i),
        -23 + 4.5 * Math.sin(s * 0.29 + i),
      ],
    },
  };
}
export const COMBAT_CONFIG = {
  THREAD_CONTACT_DIST: 2.6,
  SEARCH_RANGE_DIST: 13.5,
  KITE_NEAR_DIST: 12.5,
  MIN_CROSSING_ANGLE_DEG: 10,
  MIN_TENSION_TO_CUT: 25,
  CUT_DURATION_MS: 1100,
  CLIENT_CUT_DURATION_SEC: 1.35,
  CUT_COOLDOWN_MS: 2500,
  FAIL_COOLDOWN_MS: 650,
  PAIR_TIMEOUT_MS: 900,
  SEG_T_MIN: 0.1,
  SEG_T_MAX: 0.98,
  SPOOL_HEIGHT_OFFSET: 1.55,
  // Bot pressure: staying inside a practice rival's thread range lets the bot saw
  // through the player's line after this much continuous time.
  BOT_PRESSURE_MS: 7500,
  BOT_PRESSURE_WARN_MS: 1200,
};

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function len3(a) {
  return Math.hypot(a[0], a[1], a[2]);
}
function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/**
 * Exact 3D closest points between line segment (a0 -> a1) and segment (b0 -> b1).
 * Shared between client (`combat.js`) and server (`/api/play/route.js`).
 */
export function segmentClosestPoints(a0, a1, b0, b1) {
  const u = sub3(a1, a0);
  const v = sub3(b1, b0);
  const w = sub3(a0, b0);
  const a = dot3(u, u);
  const b = dot3(u, v);
  const c = dot3(v, v);
  const d = dot3(u, w);
  const e = dot3(v, w);
  const EPS = 1e-8;
  const D = a * c - b * b;

  let sN,
    sD = D;
  let tN,
    tD = D;

  if (D < EPS) {
    sN = 0;
    sD = 1;
    tN = e;
    tD = c;
  } else {
    sN = b * e - c * d;
    tN = a * e - b * d;
    if (sN < 0) {
      sN = 0;
      tN = e;
      tD = c;
    } else if (sN > sD) {
      sN = sD;
      tN = e + b;
      tD = c;
    }
  }

  if (tN < 0) {
    tN = 0;
    if (-d < 0) sN = 0;
    else if (-d > a) sN = sD;
    else {
      sN = -d;
      sD = a;
    }
  } else if (tN > tD) {
    tN = tD;
    if (-d + b < 0) sN = 0;
    else if (-d + b > a) sN = sD;
    else {
      sN = -d + b;
      sD = a;
    }
  }

  const tA = Math.abs(sN) < EPS ? 0 : clamp01(sN / (sD || 1));
  const tB = Math.abs(tN) < EPS ? 0 : clamp01(tN / (tD || 1));

  const pointA = [a0[0] + u[0] * tA, a0[1] + u[1] * tA, a0[2] + u[2] * tA];
  const pointB = [b0[0] + v[0] * tB, b0[1] + v[1] * tB, b0[2] + v[2] * tB];
  const midpoint = [
    (pointA[0] + pointB[0]) * 0.5,
    (pointA[1] + pointB[1]) * 0.5,
    (pointA[2] + pointB[2]) * 0.5,
  ];
  const distance = dist(pointA, pointB);

  const lu = len3(u);
  const lv = len3(v);
  let angleDeg = 0;
  if (lu > EPS && lv > EPS) {
    const cosTheta = Math.min(1, Math.max(-1, Math.abs(dot3(u, v) / (lu * lv))));
    angleDeg = (Math.acos(cosTheta) * 180) / Math.PI;
  }

  return { distance, pointA, pointB, midpoint, tA, tB, angleDeg };
}

/**
 * Check 3D thread crossing / contact between player state `a` and rival state `b`.
 * Both `a` and `b` have `{ p: [x,y,z], k: [x,y,z], tension?: number }`.
 */
export function checkThreadContact(a, b, config = COMBAT_CONFIG) {
  if (!a?.k || !b?.k || !a?.p || !b?.p) {
    return {
      contact: false,
      inRange: false,
      distance: Infinity,
      kiteDistance: Infinity,
      angleDeg: 0,
      point: null,
      pointA: null,
      pointB: null,
      tA: 0,
      tB: 0,
      reason: "NO_TARGET",
    };
  }
  const h = config.SPOOL_HEIGHT_OFFSET ?? 1.55;
  const a0 = [a.p[0], a.p[1] + h, a.p[2]];
  const b0 = [b.p[0], b.p[1] + h, b.p[2]];
  const seg = segmentClosestPoints(a0, a.k, b0, b.k);
  const kiteDistance = dist(a.k, b.k);
  const inRange =
    seg.distance < config.SEARCH_RANGE_DIST ||
    kiteDistance < config.KITE_NEAR_DIST;

  let reason = "";
  if (seg.distance > config.THREAD_CONTACT_DIST) {
    reason = "TOO_FAR";
  } else if (
    seg.tA < config.SEG_T_MIN ||
    seg.tA > config.SEG_T_MAX ||
    seg.tB < config.SEG_T_MIN ||
    seg.tB > config.SEG_T_MAX
  ) {
    reason = "NEAR_HAND";
  } else if (seg.angleDeg < config.MIN_CROSSING_ANGLE_DEG) {
    reason = "PARALLEL";
  } else if (
    typeof a.tension === "number" &&
    a.tension < config.MIN_TENSION_TO_CUT
  ) {
    reason = "LOW_TENSION";
  }

  return {
    contact: reason === "",
    inRange,
    distance: seg.distance,
    kiteDistance,
    angleDeg: seg.angleDeg,
    point: seg.midpoint,
    pointA: seg.pointA,
    pointB: seg.pointB,
    tA: seg.tA,
    tB: seg.tB,
    reason,
  };
}

export const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
export function range(a, b) {
  if (!a?.k || !b?.k || !a?.p || !b?.p) return false;
  const c = checkThreadContact(a, b);
  return c.contact || c.inRange;
}
