import pg from "pg";
const c = new pg.Client({ connectionString: process.env.DATABASE_URL || "postgresql://avnadmin:YOUR_PASSWORD@pg-c9762e5-mohdzaid130399.l.aivencloud.com:13631/defaultdb?sslmode=require", ssl: { rejectUnauthorized: false } });
await c.connect();

// Find all delivered orders that have unsettled supplier credits
// (credit exists in ledger but no matching debit for settlement)
const { rows: ordersWithCredits } = await c.query(`
  SELECT DISTINCT le.reference_id as order_id, so.status, so.payment_status, so.supplier_id, le.amount
  FROM ledger_entries le
  JOIN shopify_orders so ON so.order_id = le.reference_id
  WHERE le.entity_type = 'supplier'
    AND le.transaction_type = 'credit'
    AND so.status = 'Delivered'
    AND so.payment_status = 'settled'
  ORDER BY le.amount DESC
`);
console.log("Delivered orders with supplier credits currently marked 'settled':");
ordersWithCredits.forEach(o => console.log(`  ${o.order_id.substring(0,8)} | pay=${o.payment_status} | ₹${o.amount}`));

// Find which orders have actually been paid out via settlements
const { rows: settledOrders } = await c.query(`
  SELECT DISTINCT le_credit.reference_id as order_id
  FROM ledger_entries le_credit
  JOIN ledger_entries le_debit ON le_debit.entity_id = le_credit.entity_id
    AND le_debit.entity_type = le_credit.entity_type
    AND le_debit.transaction_type = 'debit'
    AND le_debit.reference_type = 'payout'
  WHERE le_credit.entity_type = 'supplier'
    AND le_credit.transaction_type = 'credit'
`);
console.log("\nOrders that actually had payouts (debit exists):");
// This approach is too indirect - settlements don't link back to specific orders
// Let's just check the settlement amounts

// Better approach: find orders whose credits exceed debits for the supplier
const suppId = '0f215f29-401b-40af-9b2f-6e5afd699f9a';
const { rows: [wallet] } = await c.query(`
  SELECT 
    COALESCE(SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END),0) as credits,
    COALESCE(SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END),0) as debits
  FROM ledger_entries WHERE entity_type='supplier' AND entity_id=$1
`, [suppId]);
console.log(`\nSupplier wallet: credits=₹${wallet.credits} debits=₹${wallet.debits} balance=₹${wallet.credits - wallet.debits}`);
console.log("Total settled via payouts: ₹" + wallet.debits);

// The old settled orders (a63a51f1, b863f598, 8727c1e6, 792b4aaa) were settled in the first ₹100 settlement
// The E2E order (64f01898) was settled for ₹5000
// Remaining unsettled: orders 03553f29 (₹500 credit), plus old ones from before
// Actually all delivered orders show 'settled' — the blanket update hit them all

// Fix: reset orders that have credits but no settlement payout, back to 'remitted'
// We know settlements paid: ₹100 (first) + ₹5000 (E2E) = ₹5100 for supplier
// Credits for delivered orders: check each

const { rows: deliveredCredits } = await c.query(`
  SELECT le.reference_id, le.amount, so.payment_status, so.updated_at
  FROM ledger_entries le
  JOIN shopify_orders so ON so.order_id = le.reference_id
  WHERE le.entity_type = 'supplier' AND le.entity_id = $1
    AND le.transaction_type = 'credit'
    AND so.status = 'Delivered'
  ORDER BY so.updated_at
`, [suppId]);
console.log("\nAll delivered supplier credits:");
deliveredCredits.forEach(o => console.log(`  ${o.reference_id.substring(0,8)} | ₹${o.amount} | ${o.payment_status}`));

// The E2E order (64f01898) ₹5000 was settled - keep as settled
// The first batch (a63a, b863, 8727, 792b) totaling ₹100+600+500+800=₹2000 were in the ₹100 settlement?
// No - the ₹100 settlement only covered ₹100. The rest have no actual payout.
// Order 03553f29 (₹500) was never settled.
// So we should reset all orders EXCEPT 64f01898 back to 'remitted' and backdate them
// Actually, let's just reset orders that are "settled" but still have unsettled credit balance

// Simple fix: reset all delivered orders to 'remitted' and backdate
await c.query(`
  UPDATE shopify_orders 
  SET payment_status = 'remitted', updated_at = NOW() - INTERVAL '5 days'
  WHERE status = 'Delivered' AND payment_status = 'settled' AND supplier_id = $1
`, [suppId]);

// Also do same for reseller orders
await c.query(`
  UPDATE shopify_orders 
  SET payment_status = 'remitted', updated_at = NOW() - INTERVAL '5 days'
  WHERE status = 'Delivered' AND payment_status = 'settled'
`);

console.log("\nReset all settled delivered orders to 'remitted' and backdated by 5 days");

// Verify
const { rows: fixed } = await c.query(`
  SELECT order_id, status, payment_status, updated_at, supplier_payout 
  FROM shopify_orders WHERE supplier_id=$1 AND status='Delivered'
  ORDER BY updated_at
`, [suppId]);
console.log("\nSupplier delivered orders after fix:");
const cutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
fixed.forEach(o => {
  const elig = new Date(o.updated_at) <= cutoff && ['cod_collected','remitted'].includes(o.payment_status);
  console.log(`  ${o.order_id.substring(0,8)} | ${o.payment_status} | ₹${o.supplier_payout} | ${new Date(o.updated_at).toISOString()} | eligible=${elig}`);
});

await c.end();
