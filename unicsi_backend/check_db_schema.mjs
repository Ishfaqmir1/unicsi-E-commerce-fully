import dotenv from 'dotenv';
dotenv.config();
import pg from 'pg';

const client = new pg.Client({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: { rejectUnauthorized: false }
});

await client.connect();

// Get all tables
const tables = await client.query(
  `SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name`
);
console.log('=== ALL TABLES ===');
tables.rows.forEach(r => console.log(r.table_name));

// Get columns for critical tables
const criticalTables = [
  'users', 'products', 'settlements', 'ledger_entries', 'seller_ledger',
  'tcs_ledger', 'wallets', 'suppliers', 'resellers', 'shopify_orders',
  'shopify_order_items', 'warehouses', 'product_variants', 'product_images',
  'categories', 'support_tickets', 'supplier_kyc', 'dropshipper_kyc',
  'reseller_profile_details', 'supplier_gst_details', 'supplier_bank_details',
  'reseller_gst_details', 'reseller_bank_details', 'bulk_upload_orders',
  'bulk_upload_histories', 'csv_upload_errors', 'return_orders',
  'admin_roles', 'shopify_store', 'SequelizeMeta'
];

for (const t of criticalTables) {
  const cols = await client.query(
    `SELECT column_name, data_type, is_nullable, column_default 
     FROM information_schema.columns 
     WHERE table_name='${t}' ORDER BY ordinal_position`
  );
  if (cols.rows.length > 0) {
    console.log(`\n=== ${t} (${cols.rows.length} cols) ===`);
    cols.rows.forEach(c =>
      console.log(`  ${c.column_name} | ${c.data_type} | null:${c.is_nullable} | def:${c.column_default || '-'}`)
    );
  } else {
    console.log(`\n=== ${t}: TABLE NOT FOUND ===`);
  }
}

// Check applied migrations
const migs = await client.query(`SELECT name FROM "SequelizeMeta" ORDER BY name`);
console.log('\n=== APPLIED MIGRATIONS ===');
migs.rows.forEach(r => console.log(r.name));

await client.end();
