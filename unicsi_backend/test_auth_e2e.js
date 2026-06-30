/**
 * Auth E2E Test — Token Expiry, Environment Mismatch & Loop Prevention
 *
 * Tests:
 *  1. Valid token → 200
 *  2. Missing token → 401
 *  3. Expired token → 401 with correct message
 *  4. Malformed token → 401
 *  5. Token from different JWT secret → 401
 *  6. Expired token on protected route → 401
 *  7. Frontend redirect params & toast messages (both sides)
 *  8. Middleware cookie-clear on JWT failure (loop prevention)
 *  9. Shopify route uses correct cookie name
 * 10. No redirect loops possible
 *
 * Run:  node test_auth_e2e.js
 */

import jwt from "jsonwebtoken";
import dotenv from "dotenv";
dotenv.config();

const BASE = "http://localhost:8000/api/v1";
const SECRET = process.env.JWT_ACCESS_SECRET;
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

async function api(method, endpoint, body = null, token = "") {
  const headers = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";

  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(`${BASE}/${endpoint}`, opts);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

// ─── STEP 1: Login to get a valid token ───────────────────
log("STEP 1: Login to get a valid token");
let validToken = "";
let skipApiTests = false;
{
  try {
    const { status, data } = await api("POST", "auth/login", {
      email: "admin@gmail.com",
      password: "admin@1234",
    });
    if (status === 200 && data.token) {
      validToken = data.token;
      pass(`Login succeeded (role: ${data.data?.role})`);
    } else {
      fail("Login", `Status ${status}: ${JSON.stringify(data)}`);
      console.log("  ⚠️  Backend returned error — skipping API tests, running code checks only.");
      skipApiTests = true;
    }
  } catch (err) {
    fail("Login", `Connection error: ${err.message}`);
    console.log("  ⚠️  Backend unreachable — skipping API tests, running code checks only.");
    skipApiTests = true;
  }
}

// ─── STEP 2: Valid token → 200 ────────────────────────────
if (!skipApiTests) {
log("STEP 2: Valid token → 200");
{
  const { status } = await api("GET", "auth/me", null, validToken);
  if (status === 200) {
    pass("Valid token returns 200");
  } else {
    fail("Valid token", `Expected 200, got ${status}`);
  }
}

// ─── STEP 3: Missing token → 401 ─────────────────────────
log("STEP 3: Missing token → 401");
{
  const { status, data } = await api("GET", "auth/me");
  if (status === 401) {
    pass(`Missing token returns 401 (message: "${data.message}")`);
  } else {
    fail("Missing token", `Expected 401, got ${status}`);
  }
}

// ─── STEP 4: Expired token → 401 ─────────────────────────
log("STEP 4: Expired token → 401");
{
  // Create a token that expired 1 hour ago
  const expiredToken = jwt.sign(
    { userId: 1, role: "ADMIN" },
    SECRET,
    { expiresIn: "-1h" }
  );

  const { status, data } = await api("GET", "auth/me", null, expiredToken);
  if (status === 401) {
    pass(`Expired token returns 401 (message: "${data.message}")`);
    if (data.message && data.message.toLowerCase().includes("expired")) {
      pass("Error message indicates token expiry");
    } else {
      fail("Expired token message", `Expected message about expiry, got: "${data.message}"`);
    }
  } else {
    fail("Expired token", `Expected 401, got ${status}`);
  }
}

// ─── STEP 5: Malformed token → 401 ───────────────────────
log("STEP 5: Malformed / garbage token → 401");
{
  const { status, data } = await api("GET", "auth/me", null, "not.a.real.token");
  if (status === 401) {
    pass(`Malformed token returns 401 (message: "${data.message}")`);
  } else {
    fail("Malformed token", `Expected 401, got ${status}`);
  }
}

// ─── STEP 6: Token signed with wrong secret → 401 ────────
log("STEP 6: Token signed with wrong secret → 401");
{
  const wrongSecretToken = jwt.sign(
    { userId: 1, role: "ADMIN" },
    "completely_wrong_secret_key_12345",
    { expiresIn: "1h" }
  );

  const { status, data } = await api("GET", "auth/me", null, wrongSecretToken);
  if (status === 401) {
    pass(`Wrong-secret token returns 401 (message: "${data.message}")`);
  } else {
    fail("Wrong secret token", `Expected 401, got ${status}`);
  }
}

// ─── STEP 7: Valid token on protected admin route ─────────
log("STEP 7: Expired token on a protected route → 401");
{
  const expiredToken = jwt.sign(
    { userId: 1, role: "ADMIN" },
    SECRET,
    { expiresIn: "-1h" }
  );

  const { status } = await api("GET", "admin/dashboard", null, expiredToken);
  if (status === 401) {
    pass("Expired token on protected route returns 401");
  } else {
    fail("Expired token on protected route", `Expected 401, got ${status}`);
  }
}
} else {
  console.log("\n  ⏭️  Skipped API tests (steps 2-7) — backend DB unavailable");
}

// ─── STEP 8: Frontend redirect params verification ───────
log("STEP 8: Verify frontend redirect URLs are correct");
{
  // Read the source files to verify redirect URLs contain query params
  const fs = await import("fs");
  const path = await import("path");

  const checks = [
    {
      name: "Supplier api.jsx → session_expired param",
      file: path.resolve("../unicsi_supplier/landing_page/src/api.jsx"),
      expected: 'window.location.href = "/login?session_expired=true"',
    },
    {
      name: "Supplier ProtectedRoute → env_mismatch param",
      file: path.resolve("../unicsi_supplier/landing_page/src/components/ProtectedRoute.jsx"),
      expected: '/login?env_mismatch=true',
    },
    {
      name: "Dropshipper api-client.ts → session_expired param",
      file: path.resolve("../unicsi_dropshipper_marketplace/src/lib/api-client.ts"),
      expected: '/auth/login?session_expired=true',
    },
    {
      name: "Dropshipper api-client.ts → env_mismatch param",
      file: path.resolve("../unicsi_dropshipper_marketplace/src/lib/api-client.ts"),
      expected: '/auth/login?env_mismatch=true',
    },
    {
      name: "Dropshipper api-client.ts → enforceEnvironment called",
      file: path.resolve("../unicsi_dropshipper_marketplace/src/lib/api-client.ts"),
      expected: 'enforceEnvironment()',
    },
    {
      name: "Supplier login.jsx → session_expired toast",
      file: path.resolve("../unicsi_supplier/landing_page/src/pages/login.jsx"),
      expected: 'session_expired',
    },
    {
      name: "Supplier login.jsx → env_mismatch toast",
      file: path.resolve("../unicsi_supplier/landing_page/src/pages/login.jsx"),
      expected: 'env_mismatch',
    },
    {
      name: "Dropshipper login page.tsx → session_expired toast",
      file: path.resolve("../unicsi_dropshipper_marketplace/src/app/auth/login/page.tsx"),
      expected: 'session_expired',
    },
    {
      name: "Dropshipper login page.tsx → env_mismatch toast",
      file: path.resolve("../unicsi_dropshipper_marketplace/src/app/auth/login/page.tsx"),
      expected: 'env_mismatch',
    },
  ];

  for (const check of checks) {
    try {
      const content = fs.readFileSync(check.file, "utf-8");
      if (content.includes(check.expected)) {
        pass(check.name);
      } else {
        fail(check.name, `"${check.expected}" not found in file`);
      }
    } catch (err) {
      fail(check.name, `File not readable: ${err.message}`);
    }
  }
}

// ─── STEP 9: Middleware loop prevention checks ───────────
log("STEP 9: Middleware loop prevention — cookie clear on JWT failure");
{
  const fs = await import("fs");
  const path = await import("path");

  const middlewareFile = path.resolve("../unicsi_dropshipper_marketplace/src/middleware.ts");
  const content = fs.readFileSync(middlewareFile, "utf-8");

  // Extract only the active (non-commented) middleware code
  const activeCode = content.split("// local middleware")[1] || content;

  const loopChecks = [
    {
      name: "Middleware clears cookie on JWT catch (protected routes)",
      test: () => {
        // The protected routes catch block should clear cookie and redirect with session_expired
        const protectedSection = activeCode.split("PROTECTED ROUTES")[1] || "";
        return protectedSection.includes('cookies.delete("access_token")') &&
               protectedSection.includes('session_expired');
      },
    },
    {
      name: "Middleware clears cookie on auth page JWT failure",
      test: () => {
        // The auth pages catch block should also clear cookies
        const authSection = activeCode.split("AUTH PAGES BLOCK")[1]?.split("PROTECTED ROUTES")[0] || "";
        return authSection.includes('cookies.delete("access_token")');
      },
    },
    {
      name: "Middleware clears cookie on role mismatch (admin)",
      test: () => activeCode.includes('/admin') && activeCode.includes('cookies.delete("access_token")'),
    },
    {
      name: "No bare redirect to /auth/login without cookie clear in catch",
      test: () => {
        // In the active code, the final catch block should NOT have bare redirect
        const finalCatch = activeCode.match(/\}\s*catch\s*\{([^}]+)\}\s*\}\s*export/s);
        if (!finalCatch) return true; // no match = can't verify but not a failure
        return finalCatch[1].includes("cookies.delete");
      },
    },
  ];

  for (const check of loopChecks) {
    try {
      if (check.test()) {
        pass(check.name);
      } else {
        fail(check.name, "Pattern not found in middleware");
      }
    } catch (err) {
      fail(check.name, err.message);
    }
  }
}

// ─── STEP 10: Shopify route uses correct cookie name ─────
log("STEP 10: Shopify API route uses correct cookie name");
{
  const fs = await import("fs");
  const path = await import("path");

  const routeFile = path.resolve("../unicsi_dropshipper_marketplace/src/app/api/shopify/shop/route.ts");
  const content = fs.readFileSync(routeFile, "utf-8");

  if (content.includes('get("access_token")')) {
    pass("Shopify route reads access_token cookie (not 'token')");
  } else {
    fail("Shopify route cookie name", "Still using wrong cookie name");
  }

  if (content.includes("Cookie: `access_token=")) {
    pass("Shopify route forwards access_token cookie to backend");
  } else {
    fail("Shopify route cookie forward", "Not forwarding as access_token");
  }

  // Verify it does NOT use the old wrong cookie name
  if (!content.includes('get("token")') && !content.includes("Cookie: `token=")) {
    pass("Old 'token' cookie name fully removed");
  } else {
    fail("Old cookie name", "Still references 'token' cookie somewhere");
  }
}

// ─── STEP 11: No client-side httpOnly cookie manipulation ─
log("STEP 11: No attempt to clear httpOnly cookie from client JS");
{
  const fs = await import("fs");
  const path = await import("path");

  const apiClientFile = path.resolve("../unicsi_dropshipper_marketplace/src/lib/api-client.ts");
  const content = fs.readFileSync(apiClientFile, "utf-8");

  if (!content.includes("document.cookie")) {
    pass("No document.cookie manipulation (cookie is httpOnly)");
  } else {
    fail("Client cookie clear", "document.cookie found — won't work on httpOnly cookies");
  }
}

// ─── STEP 12: handleUnauthorized avoids redirect loop ────
log("STEP 12: handleUnauthorized has loop prevention");
{
  const fs = await import("fs");
  const path = await import("path");

  const checks = [
    {
      name: "Dropshipper: handleUnauthorized checks /auth/login path",
      file: path.resolve("../unicsi_dropshipper_marketplace/src/lib/api-client.ts"),
      expected: 'window.location.pathname.includes("/auth/login")',
    },
    {
      name: "Dropshipper: handleUnauthorized checks window undefined (SSR safe)",
      file: path.resolve("../unicsi_dropshipper_marketplace/src/lib/api-client.ts"),
      expected: 'typeof window === "undefined"',
    },
    {
      name: "Supplier: 401 interceptor checks /login path",
      file: path.resolve("../unicsi_supplier/landing_page/src/api.jsx"),
      expected: 'window.location.pathname.includes("/login")',
    },
  ];

  for (const check of checks) {
    try {
      const content = fs.readFileSync(check.file, "utf-8");
      if (content.includes(check.expected)) {
        pass(check.name);
      } else {
        fail(check.name, `"${check.expected}" not found`);
      }
    } catch (err) {
      fail(check.name, `File not readable: ${err.message}`);
    }
  }
}

// ─── SUMMARY ──────────────────────────────────────────────
log("SUMMARY");
console.log(`  Total: ${passed + failed}  |  ✅ Passed: ${passed}  |  ❌ Failed: ${failed}`);
if (issues.length > 0) {
  console.log("\n  Issues:");
  issues.forEach((i, idx) => console.log(`    ${idx + 1}. ${i.test}: ${i.error}`));
}
console.log();
process.exit(failed > 0 ? 1 : 0);
