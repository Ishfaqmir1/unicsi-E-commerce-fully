// End-to-end payment flow test:
// 1. Login as dropshipper + admin + supplier
// 2. Record initial wallet balances
// 3. Create bulk order (dropshipper)
// 4. Admin verifies payment
// 5. Supplier marks delivered
// 6. Check wallet/ledger updates across all sides

const BASE = "http://localhost:8000/api/v1";

async function req(method, url, body, token, isForm = false) {
  const h = {};
  if (token) h["Authorization"] = `Bearer ${token}`;
  if (!isForm && body) h["Content-Type"] = "application/json";
  if (isForm) h["Content-Type"] = body.__ct;
  const opts = { method, headers: h };
  if (body && !isForm) opts.body = JSON.stringify(body);
  if (body && isForm) opts.body = body.__buf;
  const res = await fetch(`${BASE}${url}`, opts);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

function ok(s, label, r) {
  const i = r.status >= 200 && r.status < 300 ? "✅" : "❌";
  console.log(`${i} ${s}: ${label} [${r.status}]`);
  if (r.status >= 400) console.log("   ", JSON.stringify(r.data).slice(0, 200));
  return r;
}

async function main() {
  console.log("\n=== PAYMENT FLOW E2E TEST ===\n");

  // --- 1. Auth ---
  const admin = await req("POST", "/auth/login", { email: "admin@gmail.com", password: "admin@1234" });
  const at = admin.data?.token;
  ok("1a", "Admin login", admin);

  const drop = await req("POST", "/auth/login", { email: "niyamul.haque98@gmail.com", password: "niyamul4321@" });
  const dt = drop.data?.token;
  ok("1b", "Dropshipper login", drop);

  const sup = await req("POST", "/auth/login", { email: "mohdzaid130399@gmail.com", password: "zaid1234" });
  const st = sup.data?.token;
  ok("1c", "Supplier login", sup);

  if (!at || !dt) { console.log("❌ Auth failed"); return; }

  // --- 2. Initial balances ---
  const dw1 = await req("GET", "/dropshipper/wallet/balance", null, dt);
  ok("2a", `Dropshipper wallet: ₹${dw1.data?.data?.balance ?? dw1.data?.balance ?? '?'}`, dw1);

  let supBal1 = null;
  if (st) {
    const sw1 = await req("GET", "/suppliers/wallet/balance", null, st);
    supBal1 = sw1.data?.data?.balance ?? sw1.data?.balance;
    ok("2b", `Supplier wallet: ₹${supBal1 ?? '?'}`, sw1);
  }

  // --- 3. Find product ---
  const prods = await req("GET", "/admin/products/get-live-products", null, at);
  const pList = prods.data?.data?.products || prods.data?.products || prods.data?.data || [];
  const product = pList.find(p => p.bulk_price && Number(p.bulk_price) > 0) || pList[0];
  if (!product) { console.log("❌ No products found"); return; }
  const pid = product.product_id || product.id;
  console.log(`\n✅ 3: Product: "${product.product_name || product.title}" (ID: ${pid})`);
  console.log(`   Transfer: ₹${product.transfer_price}, Bulk: ₹${product.bulk_price}, Platform Fee: ₹${product.platform_fee}`);

  // --- 4. Create bulk order ---
  const boundary = "----Boundary" + Date.now();
  const png = Buffer.from([
    0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0x00,0x00,0x00,0x0D,0x49,0x48,0x44,0x52,
    0x00,0x00,0x00,0x01,0x00,0x00,0x00,0x01,0x08,0x02,0x00,0x00,0x00,0x90,0x77,0x53,
    0xDE,0x00,0x00,0x00,0x0C,0x49,0x44,0x41,0x54,0x08,0xD7,0x63,0xF8,0xCF,0xC0,0x00,
    0x00,0x00,0x02,0x00,0x01,0xE2,0x21,0xBC,0x33,0x00,0x00,0x00,0x00,0x49,0x45,0x4E,
    0x44,0xAE,0x42,0x60,0x82
  ]);
  const fields = {
    productId: pid,
    quantity: String(product.minimum_order_quantity || 10),
    customerName: "E2E Payment Test",
    customerPhone: "9876543210",
    customerEmail: "e2e@test.com",
    deliveryAddress: JSON.stringify({address:"123 Test St",city:"Delhi",state:"DL",pincode:"110001"}),
    transactionReference: `TXN_E2E_${Date.now()}`,
    paymentMode: "upi",
    notes: "E2E payment flow test",
  };
  let parts = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
  }
  parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="paymentScreenshot"; filename="proof.png"\r\nContent-Type: image/png\r\n\r\n`);
  const buf = Buffer.concat([Buffer.from(parts.join("")), png, Buffer.from(`\r\n--${boundary}--\r\n`)]);

  const createRes = await req("POST", "/dropshipper/bulk/orders", { __ct: `multipart/form-data; boundary=${boundary}`, __buf: buf }, dt, true);
  ok("4", "Create bulk order", createRes);
  const orderId = createRes.data?.data?.orderId || createRes.data?.data?.order?.order_id;
  if (!orderId) { console.log("❌ No order ID returned"); console.log(JSON.stringify(createRes.data, null, 2)); return; }
  console.log(`   Order ID: ${orderId}`);

  // --- 5. Admin verify payment ---
  const verify = await req("PATCH", `/admin/bulk-orders/${orderId}/verify-payment`, {}, at);
  ok("5", "Admin verify payment", verify);
  if (verify.status >= 400) {
    console.log("   Full response:", JSON.stringify(verify.data, null, 2));
  }

  // --- 6. Check order status ---
  const orders = await req("GET", `/admin/bulk-orders?page=1&limit=5`, null, at);
  const orderList = orders.data?.data?.rows || orders.data?.data || [];
  const thisOrder = Array.isArray(orderList) ? orderList.find(o => o.order_id === orderId) : null;
  if (thisOrder) {
    console.log(`   Order status: ${thisOrder.order_status}, Payment: ${thisOrder.payment_status}`);
  } else {
    console.log(`   Order not found in list (total: ${orderList.length})`);
  }

  // --- 7. Admin marks as delivered (creates ledger entries) ---
  const statusUpdate = await req("PATCH", `/admin/bulk-orders/${orderId}/status`, { status: "Delivered" }, at);
  ok("7", "Admin mark delivered", statusUpdate);
  if (statusUpdate.status >= 400) {
    console.log("   Full response:", JSON.stringify(statusUpdate.data, null, 2));
  }

  // --- 8. Check wallets after delivery ---
  console.log("\n--- Post-Delivery Wallet State ---");

  const dw2 = await req("GET", "/dropshipper/wallet/balance", null, dt);
  const dropBal2 = dw2.data?.data?.balance ?? dw2.data?.balance;
  ok("8a", `Dropshipper wallet after: ₹${dropBal2 ?? '?'}`, dw2);

  if (st) {
    const sw2 = await req("GET", "/suppliers/wallet/balance", null, st);
    const supBal2 = sw2.data?.data?.balance ?? sw2.data?.balance;
    ok("8b", `Supplier wallet after: ₹${supBal2 ?? '?'} (was ₹${supBal1})`, sw2);
  }

  // --- 9. Check ledger entries ---
  const txns = await req("GET", "/dropshipper/wallet/transactions", null, dt);
  const txnList = txns.data?.data || [];
  const latest = txnList.filter(t => t.reference_id?.includes(orderId) || t.description?.includes(orderId)).slice(0, 5);
  console.log(`\n✅ 9: Dropshipper transactions related to order: ${latest.length}`);
  latest.forEach(t => console.log(`   ${t.entry_type} ${t.amount} - ${t.description}`));

  // --- 10. Admin transaction history ---
  const adminTxns = await req("GET", "/admin/payouts/transactions", null, at);
  const adminTxnList = adminTxns.data?.data || [];
  console.log(`\n✅ 10: Admin total transactions: ${adminTxnList.length}`);
  // Show latest 3
  adminTxnList.slice(0, 3).forEach(t => console.log(`   ${t.entity_type} ${t.entry_type} ₹${t.amount} - ${t.description?.slice(0, 60)}`));

  // --- 11. Admin supplier payout status ---
  const supPay = await req("GET", "/admin/payouts/suppliers", null, at);
  const supList = supPay.data?.data || [];
  const withBal = supList.filter(s => Number(s.available_balance) > 0);
  console.log(`\n✅ 11: Suppliers with balance: ${withBal.length}`);
  withBal.forEach(s => console.log(`   ${s.business_name || s.name} - ₹${s.available_balance}`));

  console.log("\n=== TEST COMPLETE ===\n");
}

main().catch(e => console.error("Fatal:", e));
