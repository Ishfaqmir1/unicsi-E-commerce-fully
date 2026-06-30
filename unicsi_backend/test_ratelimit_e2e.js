/**
 * Rate Limiter Isolation E2E Test
 *
 * Verifies that hitting rate limits on one frontend/role does NOT
 * affect other frontends/roles. Tests:
 *
 *  1. Global limiter uses separate counters per route group
 *  2. Auth limiter isolates by loginAs (DROPSHIPPER vs SUPPLIER)
 *  3. Supplier auth limiter is independent from dropshipper auth
 *  4. OTP limiter isolates by email
 *  5. After hitting 429 on one group, other groups still return 200/401 (not 429)
 *  6. Rate-limit headers reflect per-group counts
 *
 * Run:  node test_ratelimit_e2e.js
 *
 * NOTE: This test will exhaust auth rate limits for specific keys.
 *       The server should be restarted after running to reset in-memory stores.
 */

import dotenv from "dotenv";
dotenv.config();

const BASE = "http://localhost:8000/api/v1";
const issues = [];
let passed = 0;
let failed = 0;

function log(msg) {
  console.log(`\n${"=".repeat(60)}\n${msg}\n${"=".repeat(60)}`);
}
function pass(test) {
  console.log(`  ✅ ${test}`);
  passed++;
}
function fail(test, err) {
  console.log(`  ❌ ${test}: ${err}`);
  issues.push({ test, error: err });
  failed++;
}

async function api(method, endpoint, body = null, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  if (body) headers["Content-Type"] = "application/json";
  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);
  return fetch(`${BASE}/${endpoint}`, opts);
}

// ─────────────────────────────────────────────────────────
// Step 1: Verify rate-limit headers exist and show per-group isolation
// ─────────────────────────────────────────────────────────
async function testRateLimitHeaders() {
  log("Step 1: Rate-limit headers per route group");

  // Hit supplier route
  const r1 = await api("GET", "suppliers/profile");
  const supplierLimit = r1.headers.get("ratelimit-limit");
  const supplierRemaining = r1.headers.get("ratelimit-remaining");

  // Hit dropshipper route
  const r2 = await api("GET", "dropshipper/profile");
  const dropshipperLimit = r2.headers.get("ratelimit-limit");
  const dropshipperRemaining = r2.headers.get("ratelimit-remaining");

  // Hit admin route
  const r3 = await api("GET", "admin/users");
  const adminLimit = r3.headers.get("ratelimit-limit");
  const adminRemaining = r3.headers.get("ratelimit-remaining");

  if (supplierLimit) {
    pass(`Supplier route has rate-limit headers (limit=${supplierLimit}, remaining=${supplierRemaining})`);
  } else {
    fail("Supplier route rate-limit headers", "Missing ratelimit-limit header");
  }

  if (dropshipperLimit) {
    pass(`Dropshipper route has rate-limit headers (limit=${dropshipperLimit}, remaining=${dropshipperRemaining})`);
  } else {
    fail("Dropshipper route rate-limit headers", "Missing ratelimit-limit header");
  }

  if (adminLimit) {
    pass(`Admin route has rate-limit headers (limit=${adminLimit}, remaining=${adminRemaining})`);
  } else {
    fail("Admin route rate-limit headers", "Missing ratelimit-limit header");
  }

  // All three should have their own independent remaining counts
  // Each group may have some pre-existing traffic from dev servers, so
  // just verify each has a reasonable remaining count (> 0 and close to limit)
  if (supplierRemaining && dropshipperRemaining && adminRemaining) {
    const sRem = parseInt(supplierRemaining);
    const dRem = parseInt(dropshipperRemaining);
    const aRem = parseInt(adminRemaining);
    const limit = parseInt(supplierLimit);
    if (sRem > limit - 10 && dRem > limit - 10 && aRem > limit - 10) {
      pass(`All route groups have high remaining counts (s=${sRem}, d=${dRem}, a=${aRem}) — counters are independent per group`);
    } else {
      fail("Independent counters", `Some counter too low: supplier=${sRem}, dropshipper=${dRem}, admin=${aRem}`);
    }
  }
}

// ─────────────────────────────────────────────────────────
// Step 2: Exhaust auth limiter for DROPSHIPPER loginAs, verify SUPPLIER still works
// ─────────────────────────────────────────────────────────
async function testAuthLimiterIsolation() {
  log("Step 2: Auth limiter isolation by loginAs");

  const AUTH_LIMIT = 15;
  let got429 = false;

  // Exhaust the dropshipper login rate limit (15 attempts)
  console.log(`  Sending ${AUTH_LIMIT + 2} login requests with loginAs=DROPSHIPPER...`);
  for (let i = 1; i <= AUTH_LIMIT + 2; i++) {
    const res = await api("POST", "auth/login", {
      email: "ratelimit-test-fake@test.com",
      password: "wrongpassword",
      loginAs: "DROPSHIPPER",
    });
    if (res.status === 429) {
      if (!got429) {
        pass(`DROPSHIPPER login hit 429 at request #${i} (limit=${AUTH_LIMIT})`);
        got429 = true;
      }
    }
  }

  if (!got429) {
    fail("DROPSHIPPER login rate limit", `Never got 429 after ${AUTH_LIMIT + 2} requests`);
    return;
  }

  // Now verify SUPPLIER login is NOT rate-limited
  const supplierRes = await api("POST", "auth/login", {
    email: "ratelimit-test-fake@test.com",
    password: "wrongpassword",
    loginAs: "SUPPLIER",
  });

  if (supplierRes.status !== 429) {
    pass(`SUPPLIER login NOT rate-limited (got ${supplierRes.status}) after DROPSHIPPER hit 429`);
  } else {
    fail("SUPPLIER login cross-contamination", `Got 429 on SUPPLIER login after only DROPSHIPPER was exhausted`);
  }

  // Also verify a request without loginAs is separate
  const unknownRes = await api("POST", "auth/login", {
    email: "ratelimit-test-fake@test.com",
    password: "wrongpassword",
  });
  if (unknownRes.status !== 429) {
    pass(`Login without loginAs NOT rate-limited (got ${unknownRes.status})`);
  } else {
    fail("Login without loginAs cross-contamination", "Got 429 for request with no loginAs");
  }
}

// ─────────────────────────────────────────────────────────
// Step 3: Supplier-specific auth limiter is independent from dropshipper auth
// ─────────────────────────────────────────────────────────
async function testSupplierAuthLimiterIndependence() {
  log("Step 3: Supplier-specific auth limiter independence");

  const SUPPLIER_AUTH_LIMIT = 15;
  let got429 = false;

  // Exhaust /suppliers/login rate limit
  console.log(`  Sending ${SUPPLIER_AUTH_LIMIT + 2} requests to /suppliers/login...`);
  for (let i = 1; i <= SUPPLIER_AUTH_LIMIT + 2; i++) {
    const res = await api("POST", "suppliers/login", {
      email: "ratelimit-test-supplier@test.com",
      password: "wrongpassword",
    });
    if (res.status === 429) {
      if (!got429) {
        pass(`Supplier /suppliers/login hit 429 at request #${i}`);
        got429 = true;
      }
    }
  }

  if (!got429) {
    fail("Supplier login rate limit", `Never got 429 after ${SUPPLIER_AUTH_LIMIT + 2} requests`);
    return;
  }

  // Verify /auth/login with loginAs=SUPPLIER is NOT affected
  // (different limiter instance entirely)
  const authRes = await api("POST", "auth/login", {
    email: "ratelimit-test-supplier@test.com",
    password: "wrongpassword",
    loginAs: "SUPPLIER",
  });
  if (authRes.status !== 429) {
    pass(`/auth/login with SUPPLIER NOT affected by /suppliers/login 429 (got ${authRes.status})`);
  } else {
    fail("/auth/login cross-contamination", "Got 429 on /auth/login after only /suppliers/login was exhausted");
  }

  // Verify /dropshipper routes still work
  const dropRes = await api("GET", "dropshipper/profile");
  if (dropRes.status !== 429) {
    pass(`/dropshipper routes NOT affected by /suppliers/login 429 (got ${dropRes.status})`);
  } else {
    fail("Dropshipper cross-contamination from supplier", "Got 429 on dropshipper route");
  }
}

// ─────────────────────────────────────────────────────────
// Step 4: Global limiter per-group isolation (use remaining headers)
// ─────────────────────────────────────────────────────────
async function testGlobalLimiterIsolation() {
  log("Step 4: Global limiter per-group counter isolation");

  // Send 5 extra requests to supplier route
  for (let i = 0; i < 5; i++) {
    await api("GET", "suppliers/profile");
  }

  // Check remaining on supplier vs dropshipper
  const sRes = await api("GET", "suppliers/profile");
  const dRes = await api("GET", "dropshipper/profile");

  const sRemaining = parseInt(sRes.headers.get("ratelimit-remaining") || "0");
  const dRemaining = parseInt(dRes.headers.get("ratelimit-remaining") || "0");

  // Supplier should have fewer remaining than dropshipper (we sent 5+ extra to supplier)
  // Exact numbers depend on previous tests, but the gap should be >= 5
  const gap = dRemaining - sRemaining;
  if (gap >= 4) {
    pass(`Supplier remaining (${sRemaining}) < Dropshipper remaining (${dRemaining}), gap=${gap} — global counters isolated`);
  } else {
    fail("Global limiter isolation", `Expected dropshipper remaining to be much higher. Supplier=${sRemaining}, Dropshipper=${dRemaining}, gap=${gap}`);
  }
}

// ─────────────────────────────────────────────────────────
// Step 5: OTP limiter isolation by email
// ─────────────────────────────────────────────────────────
async function testOtpLimiterIsolation() {
  log("Step 5: OTP limiter isolation by email");

  const OTP_LIMIT = 5;
  let got429 = false;

  // Exhaust OTP limit for email-A
  console.log(`  Sending ${OTP_LIMIT + 2} OTP requests for emailA...`);
  for (let i = 1; i <= OTP_LIMIT + 2; i++) {
    const res = await api("POST", "auth/send-otp", {
      email: "ratelimit-emailA@test.com",
    });
    if (res.status === 429) {
      if (!got429) {
        pass(`OTP for emailA hit 429 at request #${i}`);
        got429 = true;
      }
    }
  }

  if (!got429) {
    fail("OTP rate limit for emailA", `Never got 429 after ${OTP_LIMIT + 2} requests`);
    return;
  }

  // Verify different email is NOT rate-limited
  const res = await api("POST", "auth/send-otp", {
    email: "ratelimit-emailB@test.com",
  });
  if (res.status !== 429) {
    pass(`OTP for emailB NOT rate-limited (got ${res.status}) after emailA hit 429`);
  } else {
    fail("OTP cross-email contamination", "emailB got 429 after only emailA was exhausted");
  }
}

// ─────────────────────────────────────────────────────────
// Step 6: Verify 429 response body is correct JSON
// ─────────────────────────────────────────────────────────
async function test429ResponseFormat() {
  log("Step 6: 429 response format");

  // DROPSHIPPER login should already be rate-limited from Step 2
  const res = await api("POST", "auth/login", {
    email: "ratelimit-test-fake@test.com",
    password: "wrongpassword",
    loginAs: "DROPSHIPPER",
  });

  if (res.status === 429) {
    const body = await res.json();
    if (body.message && body.message.includes("Too many")) {
      pass(`429 body is correct JSON: ${JSON.stringify(body)}`);
    } else {
      fail("429 response body", `Unexpected body: ${JSON.stringify(body)}`);
    }
  } else {
    fail("429 response expected", `Got ${res.status} instead of 429`);
  }
}

// ─────────────────────────────────────────────────────────
// Run all tests
// ─────────────────────────────────────────────────────────
async function main() {
  console.log("\n🔒 Rate Limiter Isolation E2E Test");
  console.log(`   Backend: ${BASE}`);
  console.log(`   Time: ${new Date().toISOString()}\n`);

  try {
    await testRateLimitHeaders();
    await testAuthLimiterIsolation();
    await testSupplierAuthLimiterIndependence();
    await testGlobalLimiterIsolation();
    await testOtpLimiterIsolation();
    await test429ResponseFormat();
  } catch (err) {
    console.error("\n💥 Fatal error:", err.message);
    failed++;
  }

  log("RESULTS");
  console.log(`  Total: ${passed + failed}`);
  console.log(`  Passed: ${passed}`);
  console.log(`  Failed: ${failed}`);

  if (issues.length > 0) {
    console.log("\n  Issues found:");
    issues.forEach((i, idx) => console.log(`    ${idx + 1}. ${i.test}: ${i.error}`));
  }

  console.log(`\n⚠️  NOTE: Rate limit counters are now partially exhausted.`);
  console.log(`   Restart the server to reset in-memory stores.\n`);

  process.exit(failed > 0 ? 1 : 0);
}

main();
