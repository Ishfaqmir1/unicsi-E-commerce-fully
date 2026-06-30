import Sequelize from 'sequelize';
const seq = new Sequelize.Sequelize('defaultdb', 'avnadmin', process.env.DB_PASSWORD || 'YOUR_DB_PASSWORD', {
  host: process.env.DB_HOST || 'pg-c9762e5-mohdzaid130399.l.aivencloud.com',
  port: process.env.DB_PORT || 13631,
  dialect: 'postgres',
  dialectOptions: { ssl: { rejectUnauthorized: false } },
  logging: false,
});

// Step: arg passed
const step = process.argv[2] || 'baseline';

if (step === 'baseline') {
  // Get Zaid's supplier info
  const [users] = await seq.query(`SELECT user_id, email, role FROM "Users" WHERE email = 'mohdzaid130399@gmail.com'`);
  console.log('ZAID USER:', JSON.stringify(users[0]));

  // Get Zaid's supplier record
  const [suppliers] = await seq.query(`SELECT supplier_id, user_id FROM suppliers WHERE user_id = '${users[0].user_id}'`);
  console.log('ZAID SUPPLIER:', JSON.stringify(suppliers[0]));

  // Get resellers
  const [resellers] = await seq.query(`SELECT u.user_id, u.email, r.reseller_id FROM "Users" u JOIN resellers r ON r.user_id = u.user_id WHERE u.role = 'RESELLER' LIMIT 3`);
  console.log('RESELLERS:', JSON.stringify(resellers));

  // Current wallet balances
  const [wallets] = await seq.query(`
    SELECT entity_type, entity_id, 
      SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END) as credits,
      SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END) as debits,
      SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END) - SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END) as balance
    FROM ledger_entries GROUP BY entity_type, entity_id ORDER BY entity_type, balance DESC
  `);
  console.log('\n=== CURRENT WALLETS (BEFORE TEST) ===');
  wallets.forEach(w => console.log(`  ${w.entity_type} ${w.entity_id || 'N/A'}: balance=₹${w.balance} (credits=₹${w.credits}, debits=₹${w.debits})`));

  // Count ledger entries and settlements
  const [lc] = await seq.query(`SELECT COUNT(*) as cnt FROM ledger_entries`);
  const [sc] = await seq.query(`SELECT COUNT(*) as cnt FROM settlements`);
  console.log(`\nLedger entries: ${lc[0].cnt}, Settlements: ${sc[0].cnt}`);
}

if (step === 'after-delivery') {
  // Check the new ledger entries for our test order
  const [entries] = await seq.query(`
    SELECT le.*, so.shopify_order_name 
    FROM ledger_entries le 
    LEFT JOIN shopify_orders so ON so.order_id = le.reference_id
    WHERE so.shopify_order_name LIKE 'E2E-TEST%'
    ORDER BY le.created_at DESC
  `);
  console.log('\n=== LEDGER ENTRIES FOR E2E TEST ORDER ===');
  entries.forEach(e => console.log(`  ${e.entity_type} ${e.entity_id || 'platform'}: ${e.transaction_type} ₹${e.amount} — ${e.description}`));

  // Current wallet balances
  const [wallets] = await seq.query(`
    SELECT entity_type, entity_id, 
      SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END) as credits,
      SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END) as debits,
      SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END) - SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END) as balance
    FROM ledger_entries GROUP BY entity_type, entity_id ORDER BY entity_type, balance DESC
  `);
  console.log('\n=== WALLETS AFTER DELIVERY ===');
  wallets.forEach(w => console.log(`  ${w.entity_type} ${w.entity_id || 'N/A'}: balance=₹${w.balance}`));

  // Check order details
  const [orders] = await seq.query(`SELECT order_id, shopify_order_name, total_price, cost_price, platform_margin, supplier_payout, dropshipper_margin, status, payment_status, supplier_id, dropshipper_id FROM shopify_orders WHERE shopify_order_name LIKE 'E2E-TEST%'`);
  console.log('\n=== E2E TEST ORDER ===');
  orders.forEach(o => console.log(JSON.stringify(o, null, 2)));
}

if (step === 'after-payout') {
  // Check settlements
  const [settlements] = await seq.query(`SELECT * FROM settlements ORDER BY created_at DESC LIMIT 5`);
  console.log('\n=== RECENT SETTLEMENTS ===');
  settlements.forEach(s => console.log(`  ${s.entity_type} ${s.entity_id}: ₹${s.amount} status=${s.settlement_status} ref=${s.bank_reference || 'N/A'}`));

  // Final wallet balances
  const [wallets] = await seq.query(`
    SELECT entity_type, entity_id, 
      SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END) as credits,
      SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END) as debits,
      SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END) - SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END) as balance
    FROM ledger_entries GROUP BY entity_type, entity_id ORDER BY entity_type, balance DESC
  `);
  console.log('\n=== FINAL WALLETS AFTER PAYOUT ===');
  wallets.forEach(w => console.log(`  ${w.entity_type} ${w.entity_id || 'N/A'}: balance=₹${w.balance}`));

  // All ledger entries for the test
  const [entries] = await seq.query(`
    SELECT le.entity_type, le.entity_id, le.transaction_type, le.amount, le.description, le.reference_type
    FROM ledger_entries le 
    WHERE le.reference_id IN (SELECT order_id FROM shopify_orders WHERE shopify_order_name LIKE 'E2E-TEST%')
       OR le.reference_id IN (SELECT settlement_id FROM settlements WHERE created_at > NOW() - interval '1 hour')
    ORDER BY le.created_at
  `);
  console.log('\n=== ALL LEDGER ENTRIES (ORDER + PAYOUT) ===');
  entries.forEach(e => console.log(`  ${e.transaction_type.toUpperCase()} ${e.entity_type} ${e.entity_id || 'platform'}: ₹${e.amount} — ${e.description} [${e.reference_type}]`));
}

await seq.close();
