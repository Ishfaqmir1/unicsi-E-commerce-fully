import pg from "pg";
const client = new pg.Client({ connectionString: process.env.DATABASE_URL || "postgresql://avnadmin:YOUR_PASSWORD@pg-c9762e5-mohdzaid130399.l.aivencloud.com:13631/defaultdb?sslmode=require", ssl: { rejectUnauthorized: false } });
await client.connect();

// First check schema
const { rows: cols } = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name='ledger_entries' ORDER BY ordinal_position");
console.log("LEDGER COLUMNS:", cols.map(c=>c.column_name).join(", "));

const orderId = "64f01898-2ac7-4a78-a32c-0cc48229b763";
const suppId = "0f215f29-401b-40af-9b2f-6e5afd699f9a";

// All ledger entries for this order
const { rows: ledger } = await client.query("SELECT * FROM ledger_entries WHERE reference_id=$1", [orderId]);
console.log("\n=== LEDGER ENTRIES FOR ORDER ===");
ledger.forEach(e => console.log(`  ${e.entity_type} | ${e.transaction_type} | ₹${e.amount} | bal=₹${e.balance_after} | ${e.description}`));

// Reseller from order
// Get reseller entity_id from the ledger entry itself
const resEntry = ledger.find(e => e.entity_type === 'reseller');
const resId = resEntry ? resEntry.entity_id : null;
const suppEntry = ledger.find(e => e.entity_type === 'supplier');
console.log("\n=== ORDER ENTITY IDs ===");
console.log("Supplier entity_id:", suppEntry?.entity_id);
console.log("Reseller entity_id:", resId);

// Wallets
for (const [label, filter] of [
  ["SUPPLIER", `entity_id='${suppId}'`],
  ["PLATFORM", "entity_type='platform'"],
  ["RESELLER", `entity_id='${resId}'`]
]) {
  const { rows: [w] } = await client.query(`SELECT COALESCE(SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END),0) as credits, COALESCE(SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END),0) as debits FROM ledger_entries WHERE ${filter}`);
  console.log(`${label}: credits=₹${w.credits} debits=₹${w.debits} balance=₹${w.credits-w.debits}`);
}

// Settlements
const { rows: settlements } = await client.query("SELECT * FROM settlements ORDER BY created_at DESC LIMIT 5");
console.log("\n=== RECENT SETTLEMENTS ===");
settlements.forEach(s => console.log(JSON.stringify(s)));

await client.end();
