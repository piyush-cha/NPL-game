// Staging load test script for k6 (do NOT run 1M VUs on a local laptop)
// Usage: k6 run --vus 25 --duration 30s tests/load.k6.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.TEST_ORIGIN || "http://localhost:3000";

export default function loadTest() {
  const health = http.get(`${BASE}/api/health`);
  check(health, { "health 200": (r) => r.status === 200 });

  const playRes = http.post(
    `${BASE}/api/play`,
    JSON.stringify({
      mode: 2,
      place: 0,
      code: "LOADTEST",
      state: { p: [0.9, 13, -1.3], k: [2, 32, -22] },
    }),
    { headers: { "Content-Type": "application/json" } },
  );
  check(playRes, { "play 200": (r) => r.status === 200 });
  sleep(0.25);
}
