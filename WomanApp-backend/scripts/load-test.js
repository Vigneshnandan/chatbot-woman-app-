#!/usr/bin/env node
/**
 * Load-test script for Phase 10 task 9.
 *
 * Targets the project's own perf targets from the Global Context:
 * p95 < 300ms for standard endpoints, p95 < 800ms for aggregation/history
 * endpoints. Run this against a REAL running instance (not the in-process
 * Nest test app autocannon can't reach) — start the app first:
 *
 *   docker compose up -d postgres redis
 *   npm run start:dev        # or: npm run build && npm run start:prod
 *   node scripts/load-test.js
 *
 * The script signs up a fresh throwaway user (unique email per run, so
 * reruns don't collide), seeds ~30 water logs so /water/history has real
 * data to aggregate, then fires autocannon at:
 *   - GET /api/v1/dashboard      (standard endpoint, target p95 < 300ms)
 *   - GET /api/v1/water/history  (aggregation endpoint, target p95 < 800ms)
 *
 * Exits non-zero if either target is missed, so this is CI-usable as-is
 * (though it's not wired into ci.yml — a load test contending with e2e's
 * own Postgres/Redis usage in a shared CI runner isn't a meaningful
 * signal; run this manually against a real environment instead).
 */
const autocannon = require('autocannon');

const BASE_URL = process.env.LOAD_TEST_BASE_URL ?? 'http://localhost:3000';
const API = `${BASE_URL}/api/v1`;
const DURATION_SECONDS = Number(process.env.LOAD_TEST_DURATION ?? 10);
const CONNECTIONS = Number(process.env.LOAD_TEST_CONNECTIONS ?? 10);

const TARGETS_MS = {
  '/dashboard': 300,
  '/water/history?range=weekly': 800,
};

async function jsonFetch(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${options.method ?? 'GET'} ${path} -> ${res.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function signupAndSeed() {
  const email = `load-test-${Date.now()}@example.com`;
  const password = 'Str0ng!Passw0rd';

  const signup = await jsonFetch('/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password, timezone: 'Asia/Kolkata' }),
  });
  const accessToken = signup.accessToken;
  const authHeader = { Authorization: `Bearer ${accessToken}` };

  // Seed 30 water logs spread over the last 2 weeks so /water/history has
  // a real weekly series to aggregate rather than one empty bucket.
  for (let i = 0; i < 30; i++) {
    const occurredAt = new Date(Date.now() - i * 6 * 60 * 60 * 1000).toISOString();
    await jsonFetch('/water/logs', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        clientGeneratedId: crypto.randomUUID(),
        amountMl: 250,
        occurredAt,
      }),
    });
  }

  return authHeader;
}

async function runAgainst(path, authHeader) {
  const result = await autocannon({
    url: `${API}${path}`,
    connections: CONNECTIONS,
    duration: DURATION_SECONDS,
    headers: authHeader,
  });
  return result;
}

async function main() {
  console.log(`Load-testing ${API} (${DURATION_SECONDS}s, ${CONNECTIONS} connections per endpoint)`);
  console.log('Signing up a throwaway user and seeding water logs...');
  const authHeader = await signupAndSeed();

  let failed = false;

  for (const [path, targetMs] of Object.entries(TARGETS_MS)) {
    console.log(`\n--- GET ${path} (target p95 < ${targetMs}ms) ---`);
    const result = await runAgainst(path, authHeader);
    const p95 = result.latency.p97_5 ?? result.latency.p99;
    console.log(
      `  requests: ${result.requests.total}, ` +
        `errors: ${result.errors}, non2xx: ${result.non2xx}, ` +
        `latency p50=${result.latency.p50}ms p95~${p95}ms p99=${result.latency.p99}ms`,
    );
    if (result.errors > 0 || result.non2xx > 0) {
      console.error(`  FAIL: ${result.errors} errors / ${result.non2xx} non-2xx responses`);
      failed = true;
    }
    if (p95 > targetMs) {
      console.error(`  FAIL: p95 ${p95}ms exceeds target ${targetMs}ms`);
      failed = true;
    } else {
      console.log(`  PASS`);
    }
  }

  if (failed) {
    console.error('\nLoad test FAILED — see failures above.');
    process.exit(1);
  }
  console.log('\nLoad test PASSED — all endpoints within target p95.');
}

main().catch((err) => {
  console.error('Load test crashed:', err);
  process.exit(1);
});
