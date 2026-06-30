require('dotenv').config();
const { Client } = require('pg');

async function main() {
  const c = new Client({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: { rejectUnauthorized: false },
  });

  await c.connect();

  // Get all indexes
  const { rows: indexes } = await c.query(`
    SELECT tablename, indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = 'public'
    ORDER BY tablename, indexname
  `);

  // Get table sizes
  const { rows: sizes } = await c.query(`
    SELECT relname AS table_name,
           n_live_tup AS row_count
    FROM pg_stat_user_tables
    WHERE schemaname = 'public'
    ORDER BY n_live_tup DESC
  `);

  console.log('=== TABLE SIZES ===');
  sizes.forEach(s => console.log(`  ${s.table_name}: ~${s.row_count} rows`));

  console.log('\n=== ALL INDEXES BY TABLE ===');
  let currentTable = '';
  indexes.forEach(idx => {
    if (idx.tablename !== currentTable) {
      currentTable = idx.tablename;
      console.log(`\n[${currentTable}]`);
    }
    console.log(`  ${idx.indexname}`);
    console.log(`    ${idx.indexdef}`);
  });

  // Check for missing indexes needed by report queries
  console.log('\n=== INDEX COVERAGE CHECK FOR REPORT QUERIES ===');

  const criticalIndexes = [
    { table: 'shopify_orders', cols: ['supplier_id', 'created_at'], purpose: 'Supplier reports date range' },
    { table: 'shopify_orders', cols: ['supplier_id', 'status'], purpose: 'Supplier order stats' },
    { table: 'shopify_orders', cols: ['dropshipper_id', 'created_at'], purpose: 'Dropshipper reports' },
    { table: 'shopify_orders', cols: ['status', 'created_at'], purpose: 'Status filtering' },
    { table: 'shopify_orders', cols: ['payment_method'], purpose: 'Payment report' },
    { table: 'shopify_orders', cols: ['payment_status'], purpose: 'Payment status report' },
    { table: 'shopify_orders', cols: ['tracking_carrier'], purpose: 'Shipping report' },
    { table: 'shopify_orders', cols: ['created_at'], purpose: 'Date range scans' },
    { table: 'shopify_order_items', cols: ['order_id'], purpose: 'JOIN to orders' },
    { table: 'shopify_order_items', cols: ['supplier_id', 'order_id'], purpose: 'Supplier top products' },
    { table: 'shopify_order_items', cols: ['product_id'], purpose: 'Product grouping' },
    { table: 'products', cols: ['supplier_id'], purpose: 'Supplier product count' },
    { table: 'products', cols: ['approval_status', 'lifecycle_status'], purpose: 'Product stats' },
    { table: 'return_orders', cols: ['supplier_id', 'created_at'], purpose: 'Supplier returns' },
    { table: 'return_orders', cols: ['status'], purpose: 'Return status grouping' },
    { table: 'ndr_cases', cols: ['status'], purpose: 'NDR status grouping' },
    { table: 'ndr_cases', cols: ['createdAt'], purpose: 'NDR date filtering' },
    { table: 'settlements', cols: ['settlement_status'], purpose: 'Settlement report' },
    { table: 'settlements', cols: ['created_at'], purpose: 'Settlement date range' },
  ];

  for (const check of criticalIndexes) {
    const tableIndexes = indexes.filter(i => i.tablename === check.table);
    const colPattern = check.cols.map(c => `"${c}"`).join('.*');
    const hasIndex = tableIndexes.some(i => {
      const re = new RegExp(colPattern);
      return re.test(i.indexdef);
    });
    const status = hasIndex ? '✅' : '❌ MISSING';
    console.log(`  ${status} ${check.table}(${check.cols.join(', ')}) — ${check.purpose}`);
  }

  await c.end();
}

main().catch(e => { console.error(e.message); process.exit(1); });
