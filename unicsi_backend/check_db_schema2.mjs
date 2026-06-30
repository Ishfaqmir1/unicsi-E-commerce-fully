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

// Check tables with different casing or naming
const checkTables = [
  'Users', 'BulkOrderUploads', 'BulkUploadHistory', 'CsvUploadErrors',
  'supplier_kycs', 'dropshipper_kycs', 'shopify_stores', 'admin_roles',
  'access_roles', 'wallets', 'seller_ledger', 'tcs_ledger',
  'OTPs', 'SellerListings', 'payments', 'orders',
  'notifications', 'ndr_cases', 'inventories', 'cod_settings',
  'platform_settings', 'courier_partners'
];

for (const t of checkTables) {
  const cols = await client.query(
    `SELECT column_name, data_type, is_nullable
     FROM information_schema.columns 
     WHERE table_name='${t}' ORDER BY ordinal_position`
  );
  if (cols.rows.length > 0) {
    console.log(`\n=== ${t} (${cols.rows.length} cols) ===`);
    cols.rows.forEach(c =>
      console.log(`  ${c.column_name} | ${c.data_type} | null:${c.is_nullable}`)
    );
  } else {
    console.log(`\n=== ${t}: NOT FOUND ===`);
  }
}

// Check warehouses for missing columns from model
const wh = await client.query(
  `SELECT column_name FROM information_schema.columns WHERE table_name='warehouses'`
);
const whCols = wh.rows.map(r => r.column_name);
const modelWhCols = ['warehouse_id','supplier_id','name','city','state','country','pincode','address','warehouse_code','velocity_warehouse_id','is_active','is_deleted','created_at','updated_at'];
const missingWh = modelWhCols.filter(c => !whCols.includes(c));
if (missingWh.length) console.log(`\nWAREHOUSES MISSING: ${missingWh.join(', ')}`);

await client.end();
