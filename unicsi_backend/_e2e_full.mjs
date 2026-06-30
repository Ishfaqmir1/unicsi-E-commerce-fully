// Full E2E test: Product → Approve → Order → Deliver → Check → Pay → Verify
const BASE = 'http://localhost:8000/api/v1';

async function api(method, path, body, cookie) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (cookie) opts.headers['Cookie'] = cookie;
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(`${BASE}${path}`, opts);
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, cookie: r.headers.getSetCookie?.()?.join('; ') || '' };
}

async function login(email, password, role = 'admin') {
  const path = role === 'supplier' ? '/supplier/login' : '/auth/login';
  const r = await api('POST', path, { email, password });
  if (r.status !== 200) throw new Error(`Login failed for ${email}: ${r.status} ${JSON.stringify(r.data)}`);
  // Extract access_token cookie
  const cookies = r.cookie;
  console.log(`  ✅ Logged in as ${email} (${role})`);
  return cookies;
}

const step = process.argv[2] || 'all';

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 1: Skip supplier login — product creation handled by test endpoint
// ═══════════════════════════════════════════════════════════════════════════════
if (step === 'all' || step === '1') {
  console.log('\n══════════════════════════════════════════════');
  console.log('STEP 1: Setup — product already exists on Zaid\'s account');
  console.log('══════════════════════════════════════════════');
  console.log('  ℹ️  Using test endpoint which creates order with exact pricing');
  const fs = await import('fs');
  fs.writeFileSync('_e2e_ids.json', JSON.stringify({}));
  console.log('  ✅ Ready for step 2+3');
}

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 2: Admin approves product & sets fees
// ═══════════════════════════════════════════════════════════════════════════════
if (step === 'all' || step === '2') {
  console.log('\n══════════════════════════════════════════════');
  console.log('STEP 2: Admin approves product + sets pricing');
  console.log('══════════════════════════════════════════════');
  
  const fs = await import('fs');
  const ids = JSON.parse(fs.readFileSync('_e2e_ids.json', 'utf8'));
  
  const adminCookie = await login('admin@gmail.com', 'admin123');
  
  // Set pricing on product: platform_fee=20, shipping=100
  const priceRes = await api('PUT', `/admin/products/${ids.productId}`, {
    product_id: ids.productId,
    bulk_price: 620,          // transfer_price(500) + platform_fee(20) + shipping(100) = 620
    transfer_price: 500,
    platform_fee: 20,
    default_shipping_charge: 100,
  }, adminCookie);
  console.log(`  Set pricing: ${priceRes.status}`, JSON.stringify(priceRes.data).substring(0, 200));
  
  // Approve product
  const approveRes = await api('PUT', `/admin/products/${ids.productId}/approve`, {
    reviewNotes: 'E2E test - approved with fees'
  }, adminCookie);
  console.log(`  Approve: ${approveRes.status}`, JSON.stringify(approveRes.data).substring(0, 200));
  
  // Verify product state
  const getRes = await api('GET', `/admin/products/${ids.productId}`, null, adminCookie);
  const p = getRes.data?.data || getRes.data?.product || getRes.data;
  console.log(`  Product state: status=${p?.status || p?.approval_status}, transfer_price=${p?.transfer_price}, bulk_price=${p?.bulk_price}, platform_fee=${p?.platform_fee}, shipping=${p?.default_shipping_charge}`);
}

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 3: Create test order & deliver it
// ═══════════════════════════════════════════════════════════════════════════════
if (step === 'all' || step === '3') {
  console.log('\n══════════════════════════════════════════════');
  console.log('STEP 3: Create order & deliver');
  console.log('══════════════════════════════════════════════');
  
  const fs = await import('fs');
  const ids = JSON.parse(fs.readFileSync('_e2e_ids.json', 'utf8'));
  
  const adminCookie = await login('admin@gmail.com', 'admin123');

  // Create order with YOUR exact pricing: transfer=500, fee=20, shipping=100, selling=800, qty=10
  const createRes = await api('POST', '/test/create-single-order', {
    transfer_price: 500,
    platform_fee: 20,
    shipping_charge: 100,
    selling_price: 800,
    qty: 10,
    title: 'E2E Test Widget',
  }, adminCookie);
  
  console.log(`  Create order: ${createRes.status}`);
  
  if (createRes.data?.success) {
    const d = createRes.data;
    ids.orderId = d.orderId;
    ids.orderName = d.orderName;
    fs.writeFileSync('_e2e_ids.json', JSON.stringify(ids));
    
    console.log(`  ✅ Order: ${d.orderName} (${d.orderId})`);
    console.log(`\n  💰 PRICING BREAKDOWN:`);
    console.log(`    Per unit: transfer=₹${d.pricing_per_unit.transfer_price}, fee=₹${d.pricing_per_unit.platform_fee}, shipping=₹${d.pricing_per_unit.shipping_charge}`);
    console.log(`    Bulk price (cost to dropshipper): ₹${d.pricing_per_unit.bulk_price}/piece`);
    console.log(`    Selling price (dropshipper → customer): ₹${d.pricing_per_unit.selling_price}/piece`);
    console.log(`    Qty: ${d.qty}`);
    console.log(`\n  📊 ORDER TOTALS:`);
    console.log(`    Customer pays:      ₹${d.breakdown.total_selling} (${d.pricing_per_unit.selling_price} × ${d.qty})`);
    console.log(`    Supplier gets:      ₹${d.breakdown.supplier_payout} (${d.pricing_per_unit.transfer_price} × ${d.qty})`);
    console.log(`    Platform gets:      ₹${d.breakdown.platform_margin} ((${d.pricing_per_unit.platform_fee}+${d.pricing_per_unit.shipping_charge}) × ${d.qty})`);
    console.log(`    Dropshipper gets:   ₹${d.breakdown.dropshipper_margin} ((${d.pricing_per_unit.selling_price}-${d.pricing_per_unit.bulk_price}) × ${d.qty})`);
    console.log(`    Total splits:       ₹${d.breakdown.supplier_payout + d.breakdown.platform_margin + d.breakdown.dropshipper_margin}`);
    
    // Now deliver the order
    console.log(`\n  📦 Delivering order...`);
    const deliverRes = await api('POST', `/test/deliver-order/${d.orderId}`, {}, adminCookie);
    console.log(`  Deliver: ${deliverRes.status}`, JSON.stringify(deliverRes.data).substring(0, 300));
  } else {
    console.log('  ❌ Order creation failed:', JSON.stringify(createRes.data).substring(0, 300));
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 4: Check everything
// ═══════════════════════════════════════════════════════════════════════════════
if (step === 'all' || step === '4') {
  console.log('\n══════════════════════════════════════════════');
  console.log('STEP 4: Check ledger, wallets, payouts');
  console.log('══════════════════════════════════════════════');
  
  const adminCookie = await login('admin@gmail.com', 'admin123');
  
  // Check transactions
  const txRes = await api('GET', '/admin/payouts/transactions', null, adminCookie);
  const txs = txRes.data?.data?.transactions || [];
  console.log(`\n  📒 TRANSACTIONS (total ${txs.length}):`);
  // Show last 5
  txs.slice(0, 5).forEach(t => {
    console.log(`    ${t.type} ${t.entity_type} ${t.entity_name || ''}: ₹${t.amount} — ${t.description}`);
  });
  
  // Check supplier payouts
  const spRes = await api('GET', '/admin/payouts/suppliers', null, adminCookie);
  const suppliers = spRes.data?.data?.suppliers || [];
  console.log(`\n  🏭 SUPPLIER PAYOUTS:`);
  suppliers.filter(s => s.name?.includes('Zaid') || s.name?.includes('zaid')).forEach(s => {
    console.log(`    ${s.name}: balance=₹${s.available_balance}, last_payout=₹${s.last_payout_amount || 0}`);
  });
  
  // Check partner/reseller payouts
  const ppRes = await api('GET', '/admin/payouts/partners', null, adminCookie);
  const partners = ppRes.data?.data?.partners || [];
  console.log(`\n  🤝 PARTNER/RESELLER PAYOUTS (top 3 with balance):`);
  partners.filter(p => Number(p.available_balance) > 0).slice(0, 3).forEach(p => {
    console.log(`    ${p.name}: balance=₹${p.available_balance}, user_id=${p.user_id}`);
  });
  
  // Check wallets
  const wRes = await api('GET', '/admin/payouts/wallets', null, adminCookie);
  console.log(`\n  💰 WALLETS:`);
  const wallets = wRes.data?.data?.wallets || [];
  wallets.forEach(w => {
    console.log(`    ${w.entity_type} ${w.entity_name || ''}: balance=₹${w.balance}`);
  });
  
  // Check settlement stats
  const ssRes = await api('GET', '/admin/payouts/settlements/stats', null, adminCookie);
  console.log(`\n  📊 SETTLEMENT STATS:`, JSON.stringify(ssRes.data?.data).substring(0, 300));
}

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 5: Admin creates & processes supplier settlement
// ═══════════════════════════════════════════════════════════════════════════════
if (step === 'all' || step === '5') {
  console.log('\n══════════════════════════════════════════════');
  console.log('STEP 5: Admin pays supplier (Zaid) settlement');
  console.log('══════════════════════════════════════════════');
  
  const adminCookie = await login('admin@gmail.com', 'admin123');

  // Get Zaid's supplier ID from payouts list
  const spRes = await api('GET', '/admin/payouts/suppliers', null, adminCookie);
  const zaid = (spRes.data?.data?.suppliers || []).find(s => s.name?.includes('Zaid') || s.name?.includes('zaid'));
  if (!zaid) { console.log('  ❌ Zaid not found'); process.exit(1); }
  console.log(`  Zaid: supplier_id=${zaid.supplier_id}, balance=₹${zaid.available_balance}`);

  // Create settlement for supplier
  const createRes = await api('POST', '/admin/payouts/settlements', {
    entityType: 'supplier',
    entityId: zaid.supplier_id,
  }, adminCookie);
  console.log(`  Create settlement: ${createRes.status}`, JSON.stringify(createRes.data).substring(0, 300));
  
  const settlement = createRes.data?.settlement;
  const settlementId = settlement?.settlement_id;
  if (settlementId) {
    console.log(`  ✅ Settlement created: ${settlementId}, amount=₹${settlement.amount}`);
    // Process settlement with UTR (PATCH, not PUT)
    const processRes = await api('PATCH', `/admin/payouts/settlements/${settlementId}/process`, {
      bankReference: 'UTR-E2E-SUPPLIER-001',
    }, adminCookie);
    console.log(`  Process settlement: ${processRes.status}`, JSON.stringify(processRes.data).substring(0, 300));
  } else {
    console.log('  ⚠️  No settlement created (may need T+N days elapsed). Response:', JSON.stringify(createRes.data).substring(0, 300));
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 6: Admin creates & processes reseller settlement
// ═══════════════════════════════════════════════════════════════════════════════
if (step === 'all' || step === '6') {
  console.log('\n══════════════════════════════════════════════');
  console.log('STEP 6: Admin pays reseller settlement');
  console.log('══════════════════════════════════════════════');
  
  const adminCookie = await login('admin@gmail.com', 'admin123');

  // Get resellers with balance
  const ppRes = await api('GET', '/admin/payouts/partners', null, adminCookie);
  const partners = (ppRes.data?.data?.partners || []).filter(p => Number(p.available_balance) > 0);
  if (partners.length === 0) { console.log('  ❌ No resellers with balance'); process.exit(1); }
  
  const reseller = partners[0];
  console.log(`  Reseller: ${reseller.name}, user_id=${reseller.user_id}, balance=₹${reseller.available_balance}`);

  // Create settlement for reseller
  const createRes = await api('POST', '/admin/payouts/settlements', {
    entityType: 'seller',
    entityId: reseller.user_id,
  }, adminCookie);
  console.log(`  Create settlement: ${createRes.status}`, JSON.stringify(createRes.data).substring(0, 300));
  
  const settlement = createRes.data?.settlement;
  const settlementId = settlement?.settlement_id;
  if (settlementId) {
    console.log(`  ✅ Settlement created: ${settlementId}, amount=₹${settlement.amount}`);
    const processRes = await api('PATCH', `/admin/payouts/settlements/${settlementId}/process`, {
      bankReference: 'UTR-E2E-RESELLER-001',
    }, adminCookie);
    console.log(`  Process settlement: ${processRes.status}`, JSON.stringify(processRes.data).substring(0, 300));
  } else {
    console.log('  ⚠️  No settlement created. Response:', JSON.stringify(createRes.data).substring(0, 300));
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// STEP 7: Final verification — check everything
// ═══════════════════════════════════════════════════════════════════════════════
if (step === 'all' || step === '7') {
  console.log('\n══════════════════════════════════════════════');
  console.log('STEP 7: FINAL VERIFICATION');
  console.log('══════════════════════════════════════════════');
  
  const adminCookie = await login('admin@gmail.com', 'admin123');
  
  // Final supplier payouts
  const spRes = await api('GET', '/admin/payouts/suppliers', null, adminCookie);
  console.log('\n  🏭 FINAL SUPPLIER STATE:');
  (spRes.data?.data?.suppliers || []).filter(s => s.name?.includes('Zaid') || s.name?.includes('zaid')).forEach(s => {
    console.log(`    ${s.name}: balance=₹${s.available_balance}, last_payout=₹${s.last_payout_amount}`);
  });
  
  // Final partner payouts
  const ppRes = await api('GET', '/admin/payouts/partners', null, adminCookie);
  console.log('\n  🤝 FINAL PARTNER STATE:');
  (ppRes.data?.data?.partners || []).filter(p => Number(p.available_balance) >= 0).slice(0, 5).forEach(p => {
    console.log(`    ${p.name}: balance=₹${p.available_balance}`);
  });
  
  // Final wallets
  const wRes = await api('GET', '/admin/payouts/wallets', null, adminCookie);
  console.log('\n  💰 FINAL WALLETS:');
  (wRes.data?.data?.wallets || []).forEach(w => {
    console.log(`    ${w.entity_type} ${w.entity_name || ''}: balance=₹${w.balance}`);
  });
  
  // Final settlements
  const stRes = await api('GET', '/admin/payouts/settlements', null, adminCookie);
  console.log('\n  📋 ALL SETTLEMENTS:');
  (stRes.data?.data?.settlements || []).forEach(s => {
    console.log(`    ${s.entity_type} ${s.entity_name || ''}: ₹${s.amount} status=${s.status} ref=${s.bank_reference || 'N/A'}`);
  });
  
  // Final transactions (last 10)
  const txRes = await api('GET', '/admin/payouts/transactions', null, adminCookie);
  const txs = txRes.data?.data?.transactions || [];
  console.log(`\n  📒 LAST 10 TRANSACTIONS:`);
  txs.slice(0, 10).forEach(t => {
    console.log(`    ${t.type} ${t.entity_type} ${t.entity_name || ''}: ₹${t.amount} — ${t.description}`);
  });
}
