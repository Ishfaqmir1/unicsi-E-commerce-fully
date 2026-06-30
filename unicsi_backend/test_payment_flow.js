const BASE = "http://localhost:8000/api/v1";

async function request(method, path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

function log(label, result) {
  const icon = result.status >= 200 && result.status < 300 ? "✅" : "❌";
  console.log(`\n${icon} [${result.status}] ${label}`);
  console.log(JSON.stringify(result.data, null, 2));
}

async function main() {
  console.log("=== PAYMENT FLOW END-TO-END TEST ===\n");

  // 1. Login as admin
  console.log("--- 1. LOGIN (ADMIN) ---");
  const adminLoginRes = await request("POST", "/auth/login", {
    email: "admin@gmail.com",
    password: "admin@1234",
  });
  log("Login (admin@gmail.com)", adminLoginRes);
  const adminToken = adminLoginRes.data?.accessToken || adminLoginRes.data?.token;

  // 1b. Login as dropshipper
  console.log("\n--- 1b. LOGIN (DROPSHIPPER) ---");
  const dropLoginRes = await request("POST", "/auth/login", {
    email: "niyamul.haque98@gmail.com",
    password: "niyamul4321@",
  });
  log("Login (niyamul.haque98@gmail.com)", dropLoginRes);
  const dropToken = dropLoginRes.data?.accessToken || dropLoginRes.data?.token;

  let token = adminToken;

  if (!token) {
    console.log("\n❌ Could not obtain auth token. Cannot proceed with tests.");
    process.exit(1);
  }

  console.log(`\n🔑 Admin Token: ${token.substring(0, 30)}...`);
  if (dropToken) console.log(`🔑 Dropshipper Token: ${dropToken.substring(0, 30)}...`);

  // ============================================
  // 2. DROPSHIPPER WALLET APIs (with dropshipper token)
  // ============================================
  console.log("\n\n--- 2. DROPSHIPPER WALLET APIs (dropshipper token) ---");

  if (dropToken) {
    const walletBalance = await request("GET", "/dropshipper/wallet/balance", null, dropToken);
    log("GET /dropshipper/wallet/balance", walletBalance);

    const walletTxns = await request("GET", "/dropshipper/wallet/transactions", null, dropToken);
    log("GET /dropshipper/wallet/transactions", walletTxns);

    const walletSettlements = await request("GET", "/dropshipper/wallet/settlements", null, dropToken);
    log("GET /dropshipper/wallet/settlements", walletSettlements);

    const bankDetails = await request("GET", "/dropshipper/admin/bank-details", null, dropToken);
    log("GET /dropshipper/admin/bank-details", bankDetails);
  } else {
    console.log("⚠️  Dropshipper login failed — skipping dropshipper wallet tests");
  }

  // ============================================
  // 3. ADMIN PAYOUT APIs (may require admin role)
  // ============================================
  console.log("\n\n--- 3. ADMIN PAYOUT APIs ---");

  const walletStats = await request("GET", "/admin/payouts/wallet/stats", null, adminToken);
  log("GET /admin/payouts/wallet/stats", walletStats);

  const walletList = await request("GET", "/admin/payouts/wallet", null, adminToken);
  log("GET /admin/payouts/wallet", walletList);

  const txnStats = await request("GET", "/admin/payouts/transactions/stats", null, adminToken);
  log("GET /admin/payouts/transactions/stats", txnStats);

  const txnList = await request("GET", "/admin/payouts/transactions", null, adminToken);
  log("GET /admin/payouts/transactions", txnList);

  const settlementStats = await request("GET", "/admin/payouts/settlements/stats", null, adminToken);
  log("GET /admin/payouts/settlements/stats", settlementStats);

  const settlementList = await request("GET", "/admin/payouts/settlements", null, adminToken);
  log("GET /admin/payouts/settlements", settlementList);

  const supplierPayoutStats = await request("GET", "/admin/payouts/suppliers/stats", null, adminToken);
  log("GET /admin/payouts/suppliers/stats", supplierPayoutStats);

  const supplierPayoutList = await request("GET", "/admin/payouts/suppliers", null, adminToken);
  log("GET /admin/payouts/suppliers", supplierPayoutList);

  const partnerPayoutStats = await request("GET", "/admin/payouts/partners/stats", null, adminToken);
  log("GET /admin/payouts/partners/stats", partnerPayoutStats);

  const partnerPayoutList = await request("GET", "/admin/payouts/partners", null, adminToken);
  log("GET /admin/payouts/partners", partnerPayoutList);

  // ============================================
  // 4. COD SETTINGS
  // ============================================
  console.log("\n\n--- 4. COD SETTINGS ---");

  const codSettings = await request("GET", "/admin/logistics/cod", null, adminToken);
  log("GET /admin/logistics/cod", codSettings);

  // ============================================
  // 5. ADMIN BANK DETAILS (dropshipper token)
  // ============================================
  console.log("\n\n--- 5. ADMIN BANK DETAILS ---");

  const bankDetailsAdmin = await request("GET", "/dropshipper/admin/bank-details", null, adminToken);
  log("GET /dropshipper/admin/bank-details (admin token)", bankDetailsAdmin);

  // ============================================
  // SUMMARY
  // ============================================
  console.log("\n\n========== TEST SUMMARY ==========");
  const results = [
    { name: "Admin Login", s: adminLoginRes.status },
    { name: "Dropshipper Login", s: dropLoginRes.status },
    { name: "Admin Wallet Stats", s: walletStats.status },
    { name: "Admin Wallet List", s: walletList.status },
    { name: "Admin Txn Stats", s: txnStats.status },
    { name: "Admin Txn List", s: txnList.status },
    { name: "Admin Settlement Stats", s: settlementStats.status },
    { name: "Admin Settlement List", s: settlementList.status },
    { name: "Supplier Payout Stats", s: supplierPayoutStats.status },
    { name: "Supplier Payout List", s: supplierPayoutList.status },
    { name: "Partner Payout Stats", s: partnerPayoutStats.status },
    { name: "Partner Payout List", s: partnerPayoutList.status },
    { name: "COD Settings", s: codSettings.status },
    { name: "Admin Bank Details (admin)", s: bankDetailsAdmin.status },
  ];

  let pass = 0, fail = 0;
  for (const r of results) {
    const ok = r.s >= 200 && r.s < 300;
    if (ok) pass++; else fail++;
    console.log(`  ${ok ? "✅" : "❌"} ${r.name} — ${r.s}`);
  }
  console.log(`\n  Total: ${pass} passed, ${fail} failed out of ${results.length}`);
}

main().catch(console.error);
