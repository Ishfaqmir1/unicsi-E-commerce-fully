import pg from "pg";
const c = new pg.Client({ connectionString: process.env.DATABASE_URL || "postgresql://avnadmin:YOUR_PASSWORD@pg-c9762e5-mohdzaid130399.l.aivencloud.com:13631/defaultdb?sslmode=require", ssl: { rejectUnauthorized: false } });
await c.connect();

const orderId = '64f01898-2ac7-4a78-a32c-0cc48229b763';
const suppId = '0f215f29-401b-40af-9b2f-6e5afd699f9a';
const resId = 'cc8b6e3d-8929-4e52-b0ed-4cdece80048e';

// All ledger entries for this order
const { rows: ledger } = await c.query("SELECT entity_type, transaction_type, amount, description FROM ledger_entries WHERE reference_id=$1 ORDER BY entity_type", [orderId]);
console.log("\n=== ALL LEDGER ENTRIES FOR ORDER ===");
ledger.forEach(e => console.log("  " + e.entity_type + " | " + e.transaction_type + " | ₹" + e.amount + " | " + e.description));

// Wallet balances
for (const [label, id, type] of [["SUPPLIER", suppId, null], ["RESELLER", resId, null], ["PLATFORM", null, "platform"]]) {
  const filter = type ? "entity_type='" + type + "'" : "entity_id='" + id + "'";
  const { rows: [w] } = await c.query("SELECT COALESCE(SUM(CASE WHEN transaction_type='credit' THEN amount ELSE 0 END),0) as credits, COALESCE(SUM(CASE WHEN transaction_type='debit' THEN amount ELSE 0 END),0) as debits FROM ledger_entries WHERE " + filter);
  console.log(label + ": credits=₹" + w.credits + " debits=₹" + w.debits + " balance=₹" + (w.credits - w.debits));
}

// Settlements
const { rows: settlements } = await c.query("SELECT settlement_id, entity_type, entity_id, amount, settlement_status, bank_reference FROM settlements ORDER BY created_at DESC LIMIT 5");
console.log("\n=== SETTLEMENTS ===");
settlements.forEach(s => console.log("  " + s.entity_type + " | ₹" + s.amount + " | " + s.settlement_status + " | " + (s.bank_reference || "—")));

await c.end();
