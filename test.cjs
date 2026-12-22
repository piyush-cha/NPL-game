// End-to-end API + browser tests for Nagpur Patang League.
//
// Prerequisites:
//   - A running server at TEST_ORIGIN (default http://localhost:3000).
//   - Local Google Chrome (or set CHROME_PATH).
// Run:  npm run test:e2e
"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ORIGIN = process.env.TEST_ORIGIN || "http://localhost:3000";
const SHOTS_DIR =
  process.env.QA_SHOTS_DIR ||
  (fs.existsSync("C:\\Users\\PIYUSH\\AppData\\Local\\Temp\\opencode\\npl-qa")
    ? "C:\\Users\\PIYUSH\\AppData\\Local\\Temp\\opencode\\npl-qa"
    : path.join(os.tmpdir(), "npl-qa"));
const CHROME_PATH = [
  process.env.CHROME_PATH,
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]
  .filter(Boolean)
  .find((p) => fs.existsSync(p));
const CHROME_ARGS = [
  "--enable-unsafe-swiftshader",
  "--use-angle=swiftshader",
  "--ignore-gpu-blocklist",
  "--autoplay-policy=no-user-gesture-required",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- tiny test harness ----------
const results = [];
async function test(name, fn) {
  // Optional focused run, e.g. E2E_ONLY=desktop node test.cjs (full `npm test` runs everything).
  if (process.env.E2E_ONLY && !name.toLowerCase().includes(process.env.E2E_ONLY.toLowerCase())) {
    console.log(`\n[skip] ${name}`);
    return;
  }
  const started = Date.now();
  console.log(`\n[test] ${name}`);
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`  PASS (${Date.now() - started} ms)`);
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - started });
    console.log(`  FAIL: ${err && err.message ? err.message : err}`);
    if (err && err.stack) {
      console.log(err.stack.split("\n").slice(1, 6).join("\n"));
    }
  }
}
function log(msg) {
  console.log("  · " + msg);
}

// ---------- HTTP client with a real multi-cookie jar ----------
// Each simulated client gets its own synthetic X-Forwarded-For so auth rate
// limits (per IP, in-memory) never leak between test runs or test clients.
function makeIp() {
  const b = crypto.randomBytes(3);
  return `10.${b[0]}.${b[1]}.${b[2] || 1}`;
}
function makeClient(base = ORIGIN, ip = makeIp()) {
  const jar = new Map();
  async function call(method, pathname, body, extraHeaders = {}) {
    const headers = { "x-forwarded-for": ip, ...extraHeaders };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (jar.size) {
      headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    }
    const res = await fetch(base + pathname, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : res.headers.get("set-cookie")
          ? [res.headers.get("set-cookie")]
          : [];
    for (const sc of setCookies) {
      const pair = sc.split(";")[0];
      const idx = pair.indexOf("=");
      if (idx < 0) continue;
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1);
      if (!value || /max-age=0/i.test(sc)) jar.delete(name);
      else jar.set(name, value);
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, ok: res.ok, json, text, headers: res.headers, setCookies };
  }
  return {
    jar,
    get: (p, h) => call("GET", p, undefined, h),
    post: (p, b, h) => call("POST", p, b, h),
    play: (b) => call("POST", "/api/play", b),
    auth: (b) => call("POST", "/api/auth", b),
  };
}

// Crossed-thread test geometry: A's ivory thread crosses B's thread cleanly at
// ~28 degrees near the middle of both segments (see rules.js checkThreadContact).
const POSE_A = {
  p: [0.9, 13, -1.3],
  k: [11.2, 39.85, -35.67],
  tension: 60,
};
const POSE_B = {
  p: [15.3, 13, -2.3],
  k: [2.16, 45.96, -43.16],
  tension: 60,
};
// Same spool as POSE_B but kite shifted +18m in z (within the 22m server
// anti-teleport allowance) so the two threads no longer cross.
const POSE_B_AWAY = {
  p: POSE_B.p,
  k: [POSE_B.k[0], POSE_B.k[1], POSE_B.k[2] + 18],
  tension: 60,
};
// Far kite (thread-segment distance > SEARCH_RANGE_DIST and kite distance > 12.5m).
const POSE_FAR = {
  p: [0.9, 13, -1.3],
  k: [0.9, 60, 40],
  tension: 60,
};

const RUN = (Date.now().toString(36) + Math.random().toString(36).slice(2, 4)).toLowerCase();
const runCode = (prefix) => (prefix + RUN).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);

// ---------- API tests ----------
async function apiTests() {
  await test("API: health endpoint advertises auth + realtime + storage", async () => {
    const res = await fetch(ORIGIN + "/api/health");
    assert.equal(res.status, 200);
    const h = await res.json();
    assert.equal(h.ok, true);
    assert.equal(h.auth, "scrypt-httpOnly-session");
    assert.equal(h.realtime, "http-poll-authoritative");
    assert.ok(["memory", "postgres", "memory-fallback"].includes(h.storage));
    assert.ok(typeof h.timestamp === "number" && h.uptimeSeconds >= 0);
    log(`storage=${h.storage} uptime=${h.uptimeSeconds}s`);
  });

  await test("API: auth signup/login/logout/profile lifecycle and error handling", async () => {
    const c = makeClient();
    const uname = ("qa_" + RUN).slice(0, 20);
    const email = `${uname}@example.test`;
    const password = "kite-pass-12345";

    let r = await c.get("/api/auth");
    assert.equal(r.status, 200);
    assert.equal(r.json.authenticated, false);
    assert.equal(r.json.user, null);

    // Validation errors
    r = await c.auth({ action: "signup", username: "ab", password });
    assert.equal(r.status, 400);
    assert.match(r.json.error, /Username/);
    r = await c.auth({ action: "signup", username: uname, password: "short" });
    assert.equal(r.status, 400);
    assert.match(r.json.error, /Password/);
    r = await c.auth({ action: "signup", username: uname, password, email: "not-an-email" });
    assert.equal(r.status, 400);
    assert.match(r.json.error, /email/i);

    // Signup
    r = await c.auth({ action: "signup", username: uname.toUpperCase(), password, email, displayName: "API Tester" });
    assert.equal(r.status, 201);
    assert.equal(r.json.authenticated, true);
    assert.equal(r.json.user.username, uname, "usernames are lowercased");
    assert.equal(r.json.user.displayName, "API Tester");
    assert.ok(!/scrypt\$|passwordHash|password_hash/i.test(r.text), "password hash must never be returned");
    const setCookie = r.setCookies.find((s) => s.startsWith("npl_session="));
    assert.ok(setCookie, "signup must set npl_session cookie");
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=lax/i);
    assert.ok(c.jar.has("npl_session"));

    // Session resolves via GET /api/auth
    r = await c.get("/api/auth");
    assert.equal(r.json.authenticated, true);
    assert.equal(r.json.user.username, uname);
    assert.ok(!/scrypt\$|passwordHash/i.test(r.text));

    // Duplicate username / email rejected
    const dup = makeClient();
    r = await dup.auth({ action: "signup", username: uname, password: "other-pass-12345" });
    assert.equal(r.status, 409);
    assert.match(r.json.error, /already exists/i);
    r = await dup.auth({
      action: "signup",
      username: (uname + "x").slice(0, 22),
      password: "other-pass-12345",
      email,
    });
    assert.equal(r.status, 409);

    // Logout clears the session
    r = await c.auth({ action: "logout" });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.ok(!c.jar.has("npl_session"), "logout must clear session cookie");
    r = await c.get("/api/auth");
    assert.equal(r.json.authenticated, false);

    // Wrong password and unknown user return the same generic error
    r = await c.auth({ action: "login", username: uname, password: "definitely-wrong-1" });
    assert.equal(r.status, 401);
    assert.equal(r.json.error, "Invalid username or password.");
    r = await c.auth({ action: "login", username: "nouser_" + uname.slice(-6), password: "whatever-12345" });
    assert.equal(r.status, 401);
    assert.equal(r.json.error, "Invalid username or password.");

    // Login by username (case-insensitive) and by email
    r = await c.auth({ action: "login", username: uname.toUpperCase(), password });
    assert.equal(r.status, 200);
    assert.equal(r.json.authenticated, true);
    assert.equal(r.json.user.username, uname);
    const c2 = makeClient();
    r = await c2.auth({ action: "login", username: email, password });
    assert.equal(r.status, 200);
    assert.equal(r.json.user.username, uname);

    // Profile update requires a session and persists
    r = await makeClient().auth({ action: "updateProfile", displayName: "Hacker" });
    assert.equal(r.status, 401);
    r = await c.auth({ action: "updateProfile", displayName: "Updated Pilot" });
    assert.equal(r.status, 200);
    assert.equal(r.json.user.displayName, "Updated Pilot");

    // Bad action / wrong content type
    r = await c.auth({ action: "dropTables" });
    assert.equal(r.status, 400);
    const raw = await fetch(ORIGIN + "/api/auth", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "x",
    });
    assert.equal(raw.status, 415);
    log("auth lifecycle, validation, cookie flags and error cases verified");
  });

  await test("API: real second player presence, room isolation and legacy instant-cut rejection", async () => {
    const a = makeClient();
    const b = makeClient();
    const c = makeClient();
    const room = { mode: 2, place: 0, code: runCode("QA") };

    // A joins alone
    const a1 = await a.play({ ...room, state: POSE_A, join: true, msg: "hi" });
    assert.equal(a1.status, 200);
    assert.equal(a1.json.roomMeta.playerCount, 1);
    assert.equal(a1.json.others.length, 0);
    assert.equal(a1.json.cutState.status, "idle");
    assert.ok(a.jar.has("npl"), "/api/play sets the npl pilot cookie");

    // B joins the same room -> sees A
    const b1 = await b.play({ ...room, state: POSE_B });
    assert.equal(b1.status, 200);
    assert.equal(b1.json.others.length, 1);
    assert.equal(b1.json.others[0].id, a1.json.you.id);
    assert.equal(b1.json.roomMeta.playerCount, 2);
    assert.equal(b1.json.roomMeta.isPrivate, true);
    assert.ok(!("token" in b1.json.others[0]), "peer payload must not leak tokens");
    assert.ok(!("token" in b1.json.you), "self payload must not leak tokens");

    // C in a different place or room code sees nobody
    let c1 = await c.play({ ...room, place: 1, state: POSE_A });
    assert.equal(c1.json.others.length, 0);
    assert.notEqual(c1.json.you.id, a1.json.you.id);
    c1 = await c.play({ ...room, place: 0, code: "ZZ" + RUN.toUpperCase().slice(0, 6), state: POSE_A });
    assert.equal(c1.json.others.length, 0);

    // A's next poll (real multiplayer polling) sees B
    const a2 = await a.play({ ...room, state: POSE_A });
    assert.equal(a2.json.others.length, 1);
    assert.equal(a2.json.others[0].id, b1.json.you.id);
    assert.equal(a2.json.roomMeta.playerCount, 2);

    // Legacy single-shot `target` claim is rejected (no instant cuts)
    const a3 = await a.play({ ...room, state: POSE_A, target: b1.json.you.id });
    assert.equal(a3.status, 200);
    assert.equal(a3.json.hit, false);
    assert.equal(a3.json.cutState.status, "rejected");
    assert.equal(a3.json.cutState.reason, "instant-cut-blocked");
    assert.equal(a3.json.you.score, 0);
    assert.equal(a3.json.you.points, 0);
    const b2 = await b.play({ ...room, state: POSE_B });
    assert.equal(b2.json.you.cut, 0, "victim must not be cut by a legacy target claim");
    assert.equal(b2.json.you.score, 0);
    log("two cookie-jar players share presence; third player isolated; legacy target claim blocked");
  });

  await test("API: no-contact cuts are rejected and malformed play requests fail", async () => {
    const f = makeClient();
    const g = makeClient();
    const room = { mode: 2, place: 0, code: runCode("FAR") };
    const g1 = await g.play({ ...room, state: POSE_B, join: true });
    const f1 = await f.play({ ...room, state: POSE_FAR, join: true });
    assert.equal(f1.status, 200);
    assert.equal(f1.json.others.length, 1);
    const gId = g1.json.you.id;

    // Empty target
    let r = await f.play({
      ...room,
      state: POSE_FAR,
      cut: { action: "hold", target: "", progress: 1, tension: 60 },
    });
    assert.equal(r.json.hit, false);
    assert.equal(r.json.cutState.status, "rejected");
    assert.equal(r.json.cutState.reason, "NO_TARGET");

    // Target unavailable in this mode (bots only exist in modes 0/3/4)
    r = await f.play({
      ...room,
      state: POSE_FAR,
      cut: { action: "hold", target: "bot0", progress: 1, tension: 60 },
    });
    assert.equal(r.json.hit, false);
    assert.equal(r.json.cutState.status, "rejected");
    assert.equal(r.json.cutState.reason, "TARGET_UNAVAILABLE");

    // Far away threads -> TOO_FAR, even with progress=1 claimed
    r = await f.play({
      ...room,
      state: POSE_FAR,
      cut: { action: "hold", target: gId, progress: 1, tension: 60 },
    });
    assert.equal(r.json.hit, false);
    assert.equal(r.json.cutState.status, "rejected");
    assert.equal(r.json.cutState.reason, "TOO_FAR");
    assert.equal(r.json.cutState.progress, 0);
    assert.equal(r.json.you.score, 0);

    // Victim was not cut
    r = await g.play({ ...room, state: POSE_B });
    assert.equal(r.json.you.cut, 0);
    assert.equal(r.json.you.score, 0);

    // Low tension blocks contact even when threads cross
    const h = makeClient();
    const i = makeClient();
    const room2 = { mode: 2, place: 0, code: runCode("LOW") };
    const i1 = await i.play({ ...room2, state: POSE_B, join: true });
    await h.play({ ...room2, state: POSE_A, join: true });
    r = await h.play({
      ...room2,
      state: POSE_A,
      cut: { action: "start", target: i1.json.you.id, progress: 0, tension: 10 },
    });
    assert.equal(r.json.hit, false);
    assert.equal(r.json.cutState.status, "contact");
    assert.equal(r.json.cutState.reason, "LOW_TENSION");
    assert.equal(r.json.cutState.progress, 0);

    // Malformed payloads
    const bad = makeClient();
    r = await bad.play({ mode: 99, place: 0, state: POSE_A });
    assert.equal(r.status, 400);
    r = await bad.play({ mode: 2, place: 0, state: { p: POSE_A.p, k: [0.9, 200, -1.3] } });
    assert.equal(r.status, 400, "kite further than 90m from player must be rejected");
    r = await bad.play({ mode: 2, place: 0, state: { p: [500, 13, 0], k: [0.9, 60, 0] } });
    assert.equal(r.status, 400, "player must be near a rooftop");
    const raw = await fetch(ORIGIN + "/api/play", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "x",
    });
    assert.equal(raw.status, 415);
    log("NO_TARGET / TARGET_UNAVAILABLE / TOO_FAR / LOW_TENSION + 400/415 validation verified");
  });

  await test("API: sustained hold is required for a cut (real players, cooldown, victim relaunch)", async () => {
    const d = makeClient();
    const e = makeClient();
    const room = { mode: 2, place: 0, code: runCode("CUT") };
    const e1 = await e.play({ ...room, state: POSE_B, join: true });
    const eId = e1.json.you.id;
    const d1 = await d.play({ ...room, state: POSE_A, join: true });
    assert.equal(d1.json.others.length, 1);
    const dId = d1.json.you.id;

    // Client claims progress=1 immediately: server must ignore it and start at 0.
    const d2 = await d.play({
      ...room,
      state: POSE_A,
      cut: { action: "hold", target: eId, progress: 1, tension: 60 },
    });
    assert.equal(d2.status, 200);
    assert.equal(d2.json.hit, false);
    assert.equal(d2.json.cutState.status, "cutting");
    assert.equal(d2.json.cutState.target, eId);
    assert.equal(d2.json.cutState.progress, 0, "claimed progress=1 must be ignored");
    assert.ok(d2.json.cutState.serverElapsedMs < 150);
    assert.equal(d2.json.cutState.minDurationMs, 900);
    assert.equal(d2.json.you.score, 0);
    assert.equal(d2.json.you.points, 0);

    // Still inside the 900ms minimum hold window -> progress accrues but no cut.
    await sleep(320);
    const d3 = await d.play({
      ...room,
      state: POSE_A,
      cut: { action: "hold", target: eId, progress: 0.9, tension: 60 },
    });
    assert.equal(d3.json.hit, false);
    assert.equal(d3.json.cutState.status, "cutting");
    assert.ok(d3.json.cutState.serverElapsedMs >= 280, `elapsed=${d3.json.cutState.serverElapsedMs}`);
    assert.ok(d3.json.cutState.serverElapsedMs < 900, `elapsed=${d3.json.cutState.serverElapsedMs}`);
    assert.ok(d3.json.cutState.progress > 0.2 && d3.json.cutState.progress < 1, `progress=${d3.json.cutState.progress}`);
    assert.equal(d3.json.you.score, 0);

    // Hold past 900ms -> approved.
    const waitMs = Math.max(0, 1020 - (Date.now() - d2.json.now));
    await sleep(waitMs);
    const d4 = await d.play({
      ...room,
      state: POSE_A,
      cut: { action: "hold", target: eId, progress: 1, tension: 60 },
    });
    assert.equal(d4.json.hit, true, `expected approval, got ${JSON.stringify(d4.json.cutState)}`);
    assert.equal(d4.json.cutState.status, "approved");
    assert.equal(d4.json.cutState.target, eId);
    assert.equal(d4.json.cutState.progress, 1);
    assert.ok(d4.json.cutState.serverElapsedMs >= 900);
    assert.equal(d4.json.you.score, 100);
    assert.equal(d4.json.you.points, 100);
    assert.equal(d4.json.you.victim, eId);
    assert.ok(d4.json.you.lastHit > 0);
    log(`cut approved after ${d4.json.cutState.serverElapsedMs} ms of sustained hold`);

    // Victim sees the cut (and relaunch state) on its next poll.
    const e2 = await e.play({ ...room, state: POSE_B });
    assert.ok(e2.json.you.cut > 0, "victim record should carry cut timestamp");
    assert.ok(e2.json.now - e2.json.you.cut < 4000);
    assert.equal(e2.json.you.score, 0);

    // Immediate re-cut is rejected by attacker cooldown.
    const d5 = await d.play({
      ...room,
      state: POSE_A,
      cut: { action: "hold", target: eId, progress: 1, tension: 60 },
    });
    assert.equal(d5.json.hit, false);
    assert.equal(d5.json.cutState.status, "rejected");
    assert.equal(d5.json.cutState.reason, "COOLDOWN");
    assert.equal(d5.json.you.score, 100);

    // A cut victim cannot counter-cut while relaunching.
    const e3 = await e.play({
      ...room,
      state: POSE_B,
      cut: { action: "start", target: dId, progress: 0, tension: 60 },
    });
    assert.equal(e3.json.hit, false);
    assert.equal(e3.json.cutState.status, "rejected");
    assert.equal(e3.json.cutState.reason, "RELAUNCHING");
  });

  await test("API: breaking thread contact discards accumulated cut progress", async () => {
    const f = makeClient();
    const g = makeClient();
    const room = { mode: 2, place: 0, code: runCode("BRK") };
    const g1 = await g.play({ ...room, state: POSE_B, join: true });
    const gId = g1.json.you.id;
    await f.play({ ...room, state: POSE_A, join: true });

    // Start cutting in contact.
    const f1 = await f.play({
      ...room,
      state: POSE_A,
      cut: { action: "start", target: gId, progress: 0, tension: 60 },
    });
    assert.equal(f1.json.hit, false);
    assert.equal(f1.json.cutState.status, "cutting");
    assert.equal(f1.json.cutState.progress, 0);
    const startLocal = Date.now();

    await sleep(380);
    const f2 = await f.play({
      ...room,
      state: POSE_A,
      cut: { action: "hold", target: gId, progress: 0.6, tension: 60 },
    });
    assert.equal(f2.json.hit, false);
    assert.equal(f2.json.cutState.status, "cutting");
    assert.ok(f2.json.cutState.progress > 0.15 && f2.json.cutState.progress < 1);

    // Victim steers its kite away (18m step, within the 22m anti-teleport limit).
    const g2 = await g.play({ ...room, state: POSE_B_AWAY });
    assert.equal(g2.status, 200);
    assert.equal(g2.json.cutState.status, "idle");

    // Wait past the 900ms threshold, then keep holding: contact is gone.
    await sleep(Math.max(0, 1000 - (Date.now() - startLocal)));
    const f3 = await f.play({
      ...room,
      state: POSE_A,
      cut: { action: "hold", target: gId, progress: 1, tension: 60 },
    });
    assert.equal(f3.json.hit, false);
    assert.equal(f3.json.cutState.status, "contact", "broken contact must reset the cut session");
    assert.equal(f3.json.cutState.progress, 0);
    assert.equal(f3.json.cutState.reason, "TOO_FAR");
    assert.equal(f3.json.you.score, 0);

    // Victim steers back; attacker resumes with "hold" (not "start"). A server
    // that kept the old session would approve instantly; a correct server
    // starts a brand-new session at progress 0.
    const g3 = await g.play({ ...room, state: POSE_B });
    assert.equal(g3.status, 200);
    const f4 = await f.play({
      ...room,
      state: POSE_A,
      cut: { action: "hold", target: gId, progress: 1, tension: 60 },
    });
    assert.equal(f4.json.hit, false, "progress from before contact loss must not count");
    assert.equal(f4.json.cutState.status, "cutting");
    assert.equal(f4.json.cutState.progress, 0);
    assert.ok(f4.json.cutState.serverElapsedMs < 150);

    await sleep(Math.max(0, 1020 - (Date.now() - f4.json.now)));
    const f5 = await f.play({
      ...room,
      state: POSE_A,
      cut: { action: "hold", target: gId, progress: 1, tension: 60 },
    });
    assert.equal(f5.json.hit, true, `fresh 900ms hold should approve: ${JSON.stringify(f5.json.cutState)}`);
    assert.equal(f5.json.cutState.status, "approved");
    assert.equal(f5.json.you.score, 100);
    log("contact loss reset the server session; a fresh 900ms hold was required");
  });
}

// ---------- browser helpers ----------
let browser = null;
async function getBrowser() {
  if (!browser) {
    assert.ok(CHROME_PATH, "No local Chrome found. Set CHROME_PATH to a Chrome/Chromium binary.");
    const { chromium } = require("playwright-core");
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: CHROME_ARGS,
    });
  }
  return browser;
}
async function shot(page, name) {
  try {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS_DIR, name) });
  } catch {
    // screenshots are QA artifacts, never fatal
  }
}
// Console capture. Expected HTTP failures (401/409) triggered on purpose by the
// test are ignored, and errors that demonstrably originate inside the embedded
// cross-origin Google Maps iframes are counted separately as third-party noise
// (they are not produced by our code and cannot be fixed from this origin).
// Everything else counts as a first-party error and fails the test.
function wireConsole(page) {
  const state = { errors: [], thirdPartyNoise: [], expectHttpFailure: false };
  page.on("pageerror", (e) => state.errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (
      state.expectHttpFailure &&
      /Failed to load resource: the server responded with a status of (401|409)/.test(text)
    ) {
      return;
    }
    let srcUrl = "";
    try {
      srcUrl = msg.location()?.url || "";
    } catch {
      srcUrl = "";
    }
    let host = "";
    try {
      host = new URL(srcUrl).hostname;
    } catch {
      host = "";
    }
    const embedHost = /(^|\.)(google\.com|googleapis\.com|gstatic\.com)$/i.test(host);
    const embedText =
      /maps\.googleapis\.com|google\.com\/maps|maps\.gstatic\.com|origin 'https:\/\/(www\.)?google\.com'/i.test(text);
    if (embedHost || embedText) {
      state.thirdPartyNoise.push(`${text} [${host || "text-match"}]`);
      return;
    }
    state.errors.push(`console.error: ${text} [${host || "no-location"}]`);
  });
  return state;
}
async function getSnap(page) {
  return page.evaluate(() => {
    const d = window.__NPL_DEBUG__;
    return d && typeof d.snapshot === "function" ? d.snapshot() : null;
  });
}
async function waitForCamera(page, mode, timeout = 4000) {
  await page.waitForFunction(
    (m) => window.__NPL_DEBUG__?.snapshot?.().cameraMode === m,
    mode,
    { timeout },
  );
}
/**
 * Closed-loop hold-to-cut driver: waits for THREAD_CONTACT, holds the cut input
 * (keyboard X or touch CUT), releases on failure/relaunch, and resolves when the
 * score reaches 100. Never presses while contact is absent, so it cannot rely on
 * instant taps.
 */
async function holdCut(page, { timeoutMs = 90000, press, release, onSample } = {}) {
  const started = Date.now();
  let holding = false;
  let heldSince = 0;
  let sawContact = false;
  let sawCutting = false;
  let maxProgress = 0;
  let relaunches = 0;
  let wasRelaunching = false;
  let sawKaiPoChe = false;
  const failReasons = [];
  let failMark = "";
  let snap = null;
  while (Date.now() - started < timeoutMs) {
    snap = await getSnap(page);
    if (!snap) throw new Error("__NPL_DEBUG__ snapshot unavailable");
    if (onSample) await onSample(snap);
    if (/KAI PO CHE/i.test(snap.notice || "")) sawKaiPoChe = true;
    if (snap.cutState === "THREAD_CONTACT") sawContact = true;
    if (snap.cutState === "CUTTING") {
      sawCutting = true;
      if (snap.cutProgress > maxProgress) maxProgress = snap.cutProgress;
    }
    if (snap.cutState === "CUT_FAILED" && snap.cutReason && snap.cutReason !== failMark) {
      failMark = snap.cutReason;
      failReasons.push(snap.cutReason);
    }
    if (snap.score >= 100 || snap.cutSuccesses >= 1) {
      if (holding) {
        await release();
        holding = false;
      }
      return {
        ok: true,
        snap,
        sawContact,
        sawCutting,
        sawKaiPoChe,
        maxProgress,
        relaunches,
        failReasons,
        elapsedMs: Date.now() - started,
      };
    }
    const relaunching = /relaunching/i.test(snap.cutMessage || "");
    if (relaunching && !wasRelaunching) relaunches++;
    wasRelaunching = relaunching;
    if (holding) {
      if (relaunching || snap.cutState === "CUT_FAILED" || snap.cutState === "IDLE") {
        await release();
        holding = false;
        await sleep(90);
      } else if (Date.now() - heldSince > 9000) {
        await release();
        holding = false;
        await sleep(90);
      }
    } else if (snap.cutState === "THREAD_CONTACT" && !relaunching) {
      await press();
      holding = true;
      heldSince = Date.now();
    }
    await sleep(45);
  }
  if (holding) await release();
  return {
    ok: false,
    snap,
    sawContact,
    sawCutting,
    sawKaiPoChe,
    maxProgress,
    relaunches,
    failReasons,
    elapsedMs: Date.now() - started,
  };
}

// ---------- browser tests ----------
async function desktopBrowserTest() {
  await test("Browser (desktop): account UI, tap-X never cuts, hold-to-cut succeeds, 5 camera modes, clean exit", async () => {
    // Surface an unreachable server clearly before launching a browser.
    const probe = await fetch(ORIGIN + "/api/health").catch(() => null);
    assert.ok(probe && probe.ok, `Server unreachable at ${ORIGIN}. Start it first (npm run dev).`);
    const b = await getBrowser();
    const ctx = await b.newContext({
      viewport: { width: 1366, height: 768 },
      extraHTTPHeaders: { "x-forwarded-for": makeIp() },
    });
    const page = await ctx.newPage();
    const logs = wireConsole(page);
    try {
      // ---- 1. Landing page ----
      await page.goto(ORIGIN, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.getByRole("button", { name: /PLAY NOW/i }).waitFor({ timeout: 30000 });
      await page.waitForTimeout(500);
      // Wait for the optimized avatar image to finish decoding (first-hit image
      // optimization can be slower in a production server than in dev).
      await page.waitForFunction(
        () => {
          const img = document.querySelector(".profile img");
          return !!img && img.complete && img.naturalWidth > 0;
        },
        null,
        { timeout: 15000 },
      );
      const avatar = await page.locator(".profile img").evaluate((img) => ({
        complete: img.complete,
        w: img.naturalWidth,
        src: img.currentSrc || img.src,
      }));
      assert.ok(avatar.complete && avatar.w > 0, `avatar did not load: ${JSON.stringify(avatar)}`);
      assert.match(avatar.src, /_next\/image/, "avatar should be served through next/image");
      assert.match((await page.locator(".profile").innerText()).replace(/\s+/g, " "), /Kite Rookie/);
      await shot(page, "01-landing.png");

      // ---- 2. Account UI: create account ----
      const uname = ("ui_" + RUN + "b").slice(0, 20).toLowerCase();
      await page.locator("button.profile").click();
      await page.locator("article h2", { hasText: "PLAYER PROFILE" }).waitFor({ timeout: 5000 });
      await shot(page, "02-account-panel.png");
      await page.getByRole("button", { name: /^Create account$/ }).first().click();
      await page.getByPlaceholder("Username").fill(uname);
      await page.getByPlaceholder("Email (optional)").fill(`${uname}@example.test`);
      await page.getByPlaceholder("Password (min 8 characters)").fill("kite-pass-12345");
      await page.locator('form.authForm button[type="submit"]').click();
      await page.getByText(/Signed in as/).waitFor({ timeout: 15000 });
      let panel = (await page.locator("article").innerText()).replace(/\s+/g, " ");
      assert.match(panel, new RegExp(`@${uname}`), `panel should show handle: ${panel.slice(0, 200)}`);
      let header = (await page.locator(".profile").innerText()).replace(/\s+/g, " ");
      assert.match(header, new RegExp(`@${uname} •`), `header should show handle: ${header}`);
      const cookies = await ctx.cookies();
      const sess = cookies.find((c) => c.name === "npl_session");
      assert.ok(sess && sess.httpOnly && sess.sameSite === "Lax", `session cookie flags: ${JSON.stringify(sess)}`);
      const me = await page.evaluate(() => fetch("/api/auth").then((r) => r.json()));
      assert.equal(me.authenticated, true);
      assert.equal(me.user.username, uname);
      log(`signup ok in UI; header="${header}"`);
      await shot(page, "03-account-signedin.png");

      // ---- 3. Sign out, duplicate signup, bad password, login ----
      await page.getByRole("button", { name: /Sign out/i }).click();
      const submitBtn = page.locator('form.authForm button[type="submit"]');
      await submitBtn.filter({ hasText: /^Sign in$/ }).waitFor({ timeout: 8000 });
      assert.ok(!(await page.locator(".profile").innerText()).includes(`@${uname}`), "header handle cleared after sign-out");

      logs.expectHttpFailure = true;
      await page.getByRole("button", { name: /^Create account$/ }).first().click();
      await page.getByPlaceholder("Username").fill(uname);
      await page.getByPlaceholder("Password (min 8 characters)").fill("another-pass-999");
      await page.locator('form.authForm button[type="submit"]').click();
      await page.locator(".authError").waitFor({ timeout: 10000 });
      assert.match(await page.locator(".authError").innerText(), /already exists/i);
      await page.waitForTimeout(200);
      logs.expectHttpFailure = false;

      // Switch the mode toggle back to login (type=button; the submit button is type=submit).
      await page.locator('form.authForm button[type="button"]', { hasText: "Sign in" }).click();
      await page.getByPlaceholder("Username").fill(uname);
      await page.getByPlaceholder("Password", { exact: true }).fill("wrong-pass-123");
      logs.expectHttpFailure = true;
      await page.locator('form.authForm button[type="submit"]').click();
      await page.locator(".authError").waitFor({ timeout: 10000 });
      assert.match(await page.locator(".authError").innerText(), /Invalid username or password/i);
      await shot(page, "04-account-login-error.png");
      await page.waitForTimeout(200);
      logs.expectHttpFailure = false;

      await page.getByPlaceholder("Password", { exact: true }).fill("kite-pass-12345");
      await page.locator('form.authForm button[type="submit"]').click();
      await page.getByText(/Signed in as/).waitFor({ timeout: 15000 });
      header = (await page.locator(".profile").innerText()).replace(/\s+/g, " ");
      assert.match(header, new RegExp(`@${uname} •`));
      log("duplicate signup, wrong password and re-login verified in UI");
      await page.getByRole("button", { name: "Close" }).click();

      // ---- 4. Private multiplayer room with no rivals: tap X fails deterministically ----
      await page.getByRole("button", { name: /GAME MODES/i }).click();
      await page.getByRole("button", { name: /Multiplayer Rooftop/i }).click();
      await page.getByPlaceholder("Room code (blank for public)").waitFor({ timeout: 5000 });
      const roomCode = runCode("UI");
      await page.getByPlaceholder("Room code (blank for public)").fill(roomCode);
      await page.getByRole("button", { name: /Choose rooftop/i }).click();
      await page.getByRole("button", { name: /Start flying/i }).waitFor({ timeout: 8000 });
      await page.getByRole("button", { name: /Start flying/i }).click();
      await page.waitForFunction(
        (code) => {
          const s = window.__NPL_DEBUG__?.snapshot?.();
          return s && s.online && s.mode === 2 && s.code === code;
        },
        roomCode,
        { timeout: 40000 },
      );
      await page.waitForFunction(
        () => {
          const s = window.__NPL_DEBUG__?.snapshot?.();
          return s && s.online && s.cutState === "IDLE" && s.threads.some((t) => t.owner === "self" && t.visible);
        },
        null,
        { timeout: 15000 },
      );
      let snap = await getSnap(page);
      assert.equal(snap.peers.length, 0, "private room should have no other players");
      assert.equal(snap.score, 0);
      // Tap X once with no rival: must fail, never cut or score.
      await page.keyboard.press("x");
      await page.waitForFunction(
        () => window.__NPL_DEBUG__?.snapshot?.().cutState === "CUT_FAILED",
        null,
        { timeout: 3000 },
      );
      snap = await getSnap(page);
      assert.equal(snap.cutState, "CUT_FAILED");
      assert.equal(snap.cutReason, "NO_TARGET");
      assert.equal(snap.cutBadge, "CUT FAILED");
      assert.equal(snap.cutAttempts, 1);
      assert.equal(snap.cutSuccesses, 0);
      assert.equal(snap.score, 0);
      const failHud = (await page.locator(".cutStatus").innerText()).replace(/\s+/g, " ");
      assert.match(failHud, /CUT FAILED/i, `cut status widget: ${failHud}`);
      assert.match(failHud, /No rival in sky/i, `cut status widget: ${failHud}`);
      await shot(page, "05-tap-x-no-rival-desktop.png");
      // Recovers to IDLE after the short anti-spam cooldown.
      await page.waitForFunction(
        () => window.__NPL_DEBUG__?.snapshot?.().cutState === "IDLE",
        null,
        { timeout: 4000 },
      );
      log("private room: tap X with no rival -> CUT_FAILED (NO_TARGET), score 0, recovers to IDLE");

      // ---- 5. Pause + exit back to menu ----
      await page.keyboard.press("Escape");
      await page.getByText("Flight paused").waitFor({ timeout: 5000 });
      await page.getByRole("button", { name: /Resume/i }).waitFor({ timeout: 3000 });
      await page.keyboard.press("Escape"); // unpause via Escape, same as keyboard users
      await page.getByText("Flight paused").waitFor({ state: "hidden", timeout: 5000 });
      await page.keyboard.press("Escape");
      await page.getByText("Flight paused").waitFor({ timeout: 5000 });
      await page.getByRole("button", { name: /Back to menu/i }).click();
      await page.getByRole("button", { name: /PLAY NOW/i }).waitFor({ timeout: 10000 });
      await page.waitForFunction(() => window.__NPL_DEBUG__ === undefined, null, { timeout: 5000 });
      log("pause veil (Escape/Resume) and exit-to-menu verified; debug hook disposed");

      // ---- 6. Kite Battle (mode 0) with practice rival Raju ----
      await page.locator(".pair button").first().click(); // "MULTIPLAYER ROOFTOP" -> mode list
      await page.getByRole("button", { name: /Kite Battle/i }).first().click();
      await page.getByRole("button", { name: /Start flying/i }).waitFor({ timeout: 8000 });
      await page.getByRole("button", { name: /Start flying/i }).click();
      await page.getByText("Raju • BOT").waitFor({ timeout: 40000 });
      await page.waitForFunction(
        () => {
          const s = window.__NPL_DEBUG__?.snapshot?.();
          return (
            s &&
            s.online &&
            s.mode === 0 &&
            s.threads.some((t) => t.owner === "self" && t.visible && t.span > 15) &&
            s.threads.some((t) => t.owner === "bot0" && t.visible && t.span > 15)
          );
        },
        null,
        { timeout: 20000 },
      );
      snap = await getSnap(page);
      const selfT = snap.threads.find((t) => t.owner === "self");
      const botT = snap.threads.find((t) => t.owner === "bot0");
      assert.ok(selfT.visible && botT.visible, "both threads must be visible");
      assert.ok(selfT.span > 20 && botT.span > 20, `unexpected thread spans: ${selfT.span}/${botT.span}`);
      assert.ok(selfT.ribbonOpacity > 0.3 && botT.ribbonOpacity > 0.3, "thread ribbons must be clearly visible");
      assert.equal(snap.score, 0);
      assert.equal(await page.locator("canvas").count(), 1, "exactly one WebGL canvas");
      log(`threads visible: self span=${selfT.span} ${selfT.lineColor}; bot0 span=${botT.span} ${botT.lineColor}`);
      await shot(page, "06-ingame-desktop.png");

      // FPS sample (software SwiftShader in headless CI — informational only).
      const fps = await page.evaluate(
        () =>
          new Promise((resolve) => {
            let frames = 0;
            const start = performance.now();
            const tick = (now) => {
              frames++;
              if (now - start >= 2000) resolve(Number((frames / ((now - start) / 1000)).toFixed(1)));
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          }),
      );
      log(`headless SwiftShader rAF rate: ${fps} fps (informational)`);

      // ---- 7. Rapid tap spamming X must never cut or score ----
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("x");
        await page.waitForTimeout(80);
      }
      await page.waitForTimeout(180);
      const afterTaps = await getSnap(page);
      assert.equal(afterTaps.score, 0, "tapping X must not score");
      assert.equal(afterTaps.cutSuccesses, 0, "tapping X must not register a cut");
      assert.notEqual(afterTaps.cutState, "CUT_SUCCESS");
      log(`8 rapid X taps: state=${afterTaps.cutState}, attempts=${afterTaps.cutAttempts}, score=${afterTaps.score}`);

      // ---- 8. Sustained hold on X cuts Raju online ----
      let cutShotTaken = false;
      const cut = await holdCut(page, {
        timeoutMs: 90000,
        press: async () => {
          await page.keyboard.down("x");
        },
        release: async () => {
          await page.keyboard.up("x");
        },
        onSample: async (s) => {
          if (!cutShotTaken && s.cutState === "CUTTING" && s.cutProgress > 0.2) {
            cutShotTaken = true;
            await shot(page, "07-cutting-desktop.png");
          }
        },
      });
      assert.ok(
        cut.ok,
        `hold-to-cut did not succeed in time (state=${cut.snap?.cutState}, badge=${cut.snap?.cutBadge}, notice=${cut.snap?.notice})`,
      );
      assert.ok(cut.sawContact, "THREAD_CONTACT state should be observed before cutting");
      assert.ok(cut.sawCutting, "CUTTING state should be observed while holding X");
      assert.ok(cut.maxProgress > 0.1, `progress should build while holding, max=${cut.maxProgress}`);
      // React publishes HUD state on the next engine tick; under headless
      // software rendering that can lag the snapshot by a few frames.
      await page
        .waitForFunction(() => /\b100 pts\b/.test(document.body.innerText), null, { timeout: 10000 })
        .catch(() => {});
      const atSuccess = await getSnap(page);
      const hudText = (await page.locator("body").innerText()).replace(/\s+/g, " ");
      assert.equal(atSuccess.score, 100);
      assert.equal(atSuccess.cutSuccesses, 1);
      // The KAI PO CHE banner is transient (2.4s), so assert it from the polled
      // snapshots captured at the moment the cut was approved.
      assert.ok(cut.sawKaiPoChe, "KAI PO CHE banner should be announced on cut approval");
      assert.match(hudText, /\b100 pts\b/, `HUD score should read 100 pts; HUD excerpt: ${hudText.slice(0, 260)}`);
      log(
        `hold-to-cut approved after ${cut.elapsedMs} ms (max progress ${cut.maxProgress}, relaunch cycles ${cut.relaunches})`,
      );
      await shot(page, "08-cut-success-desktop.png");

      // Cut cinematic focus expires and returns to the player's selected mode.
      await page.waitForFunction(
        () => window.__NPL_DEBUG__?.snapshot?.().cameraMode === "third",
        null,
        { timeout: 6000 },
      );
      log("cut cinematic auto-recovered to third-person camera");

      // ---- 9. All five camera modes + C-key cycling ----
      const camSwitch = page.locator(".camSwitch");
      const pickCam = async (label, mode, shotName) => {
        await camSwitch.getByRole("button", { name: label, exact: true }).click();
        await waitForCamera(page, mode);
        if (shotName) await shot(page, shotName);
        return getSnap(page);
      };
      let s = await pickCam("Free", "freecam");
      assert.equal(s.cameraState.mode, "freecam");
      assert.equal(s.cameraState.cinematic, false);
      s = await pickCam("Kite", "kite", "09-camera-kite.png");
      assert.equal(s.cameraState.mode, "kite");
      s = await pickCam("Duel", "combat", "10-camera-duel.png");
      assert.equal(s.cameraState.mode, "combat");
      s = await pickCam("Cine", "cinematic", "11-camera-cine.png");
      assert.equal(s.cameraState.cinematic, true);
      // Manual "Cine" is a persistent showcase orbit, not a broken/instant-expiring mode.
      await page.waitForTimeout(900);
      s = await getSnap(page);
      assert.equal(s.cameraMode, "cinematic", "manual Cine mode must persist until changed");
      s = await pickCam("3P", "third");
      assert.equal(s.cameraState.mode, "third");

      // C key cycles through third -> freecam -> kite -> combat -> third
      for (const expected of ["freecam", "kite", "combat", "third"]) {
        await page.keyboard.press("c");
        await waitForCamera(page, expected);
      }
      log("5 camera modes (3P/Free/Kite/Duel/Cine) + C-key cycle verified");

      // ---- 10. Exit and assert zero console errors ----
      await page.keyboard.press("Escape");
      await page.getByText("Flight paused").waitFor({ timeout: 5000 });
      await page.getByRole("button", { name: /Back to menu/i }).click();
      await page.getByRole("button", { name: /PLAY NOW/i }).waitFor({ timeout: 10000 });
      await page.waitForTimeout(400);
      assert.deepEqual(logs.errors, [], "browser console errors: " + logs.errors.join(" | "));
      log(
        `exited to menu; zero first-party console errors or page exceptions` +
          (logs.thirdPartyNoise.length
            ? ` (ignored ${logs.thirdPartyNoise.length} third-party Google Maps iframe console errors)`
            : ""),
      );
    } finally {
      await ctx.close();
    }
  });
}

async function mobileBrowserTest() {
  await test("Browser (mobile 390x844 touch): landing, flight, touch-hold CUT cuts rival", async () => {
    const b = await getBrowser();
    const ctx = await b.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
      extraHTTPHeaders: { "x-forwarded-for": makeIp() },
    });
    const page = await ctx.newPage();
    const logs = wireConsole(page);
    try {
      await page.goto(ORIGIN, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.getByRole("button", { name: /PLAY NOW/i }).waitFor({ timeout: 30000 });
      await page.waitForTimeout(700);
      await shot(page, "12-mobile-landing.png");
      await page.getByRole("button", { name: /PLAY NOW/i }).click();
      await page.getByRole("button", { name: /Start flying/i }).waitFor({ timeout: 8000 });
      await shot(page, "13-mobile-launchpad.png");
      await page.getByRole("button", { name: /Start flying/i }).click();
      await page.getByText("Raju • BOT").waitFor({ timeout: 45000 });
      await page.waitForFunction(
        () => {
          const s = window.__NPL_DEBUG__?.snapshot?.();
          return s && s.online && s.mode === 0 && s.threads.some((t) => t.owner === "bot0" && t.visible);
        },
        null,
        { timeout: 20000 },
      );

      // Touch controls (walk stick, steer stick, CUT button) are rendered & on-screen.
      const cutBtn = page.locator("button.cut");
      await cutBtn.waitFor({ state: "visible", timeout: 5000 });
      assert.equal(await page.locator(".stick").count(), 2, "walk + steer touch sticks expected");
      const box = await cutBtn.boundingBox();
      assert.ok(box && box.width >= 40 && box.height >= 40, `CUT button too small: ${JSON.stringify(box)}`);
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844, "CUT button must be on-screen");
      log(`touch CUT button at (${Math.round(box.x)},${Math.round(box.y)}) ${Math.round(box.width)}x${Math.round(box.height)} px`);
      await shot(page, "14-mobile-ingame.png");

      // Drive the CUT button with genuine CDP touch events held down.
      const cdp = await ctx.newCDPSession(page);
      const tx = Math.round(box.x + box.width / 2);
      const ty = Math.round(box.y + box.height / 2);
      const touchDown = () =>
        cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x: tx, y: ty, id: 1, radiusX: 6, radiusY: 6, force: 1 }],
        });
      const touchUp = () =>
        cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

      let cutShotTaken = false;
      const res = await holdCut(page, {
        timeoutMs: 90000,
        press: touchDown,
        release: touchUp,
        onSample: async (s) => {
          if (!cutShotTaken && s.cutState === "CUTTING" && s.cutProgress > 0.2) {
            cutShotTaken = true;
            await shot(page, "15-mobile-cutting.png");
          }
        },
      });
      assert.ok(
        res.ok,
        `touch-hold CUT did not succeed (state=${res.snap?.cutState}, badge=${res.snap?.cutBadge}, notice=${res.snap?.notice})`,
      );
      assert.ok(res.sawCutting, "CUTTING state must be reached while holding touch CUT");
      assert.ok(res.maxProgress > 0.1, `progress should build, max=${res.maxProgress}`);
      assert.ok(res.sawKaiPoChe, "KAI PO CHE announcement expected on cut approval");
      await page
        .waitForFunction(() => /\b100 pts\b/.test(document.body.innerText), null, { timeout: 10000 })
        .catch(() => {});
      const txt = (await page.locator("body").innerText()).replace(/\s+/g, " ");
      assert.match(txt, /\b100 pts\b/, `HUD excerpt: ${txt.slice(0, 260)}`);
      log(`mobile touch-hold cut approved after ${res.elapsedMs} ms (max progress ${res.maxProgress})`);
      await shot(page, "16-mobile-cut-success.png");
      assert.deepEqual(logs.errors, [], "mobile console errors: " + logs.errors.join(" | "));
      log(
        `mobile flow clean` +
          (logs.thirdPartyNoise.length
            ? ` (ignored ${logs.thirdPartyNoise.length} third-party map-iframe console errors)`
            : ""),
      );
    } finally {
      await ctx.close();
    }
  });
}

// ---------- runner ----------
(async () => {
  console.log(`Nagpur Patang League E2E — origin ${ORIGIN}`);
  console.log(`Screenshots: ${SHOTS_DIR}`);
  const reachable = await fetch(ORIGIN + "/api/health").catch(() => null);
  if (!reachable || !reachable.ok) {
    console.error(`\nServer unreachable at ${ORIGIN}. Start it first (npm run dev or npm run start).`);
    process.exit(1);
  }
  try {
    await apiTests();
    await desktopBrowserTest();
    await mobileBrowserTest();
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  const failed = results.filter((r) => !r.ok);
  console.log("\n================ E2E SUMMARY ================");
  for (const r of results) {
    console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.ms.toString().padStart(6)} ms  ${r.name}`);
  }
  console.log(`\n${results.length - failed.length}/${results.length} passed, ${failed.length} failed`);
  if (failed.length) process.exit(1);
})().catch((err) => {
  console.error("E2E runner crashed:", err);
  process.exit(1);
});
