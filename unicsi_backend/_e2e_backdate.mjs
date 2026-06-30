import pg from "pg";
const client = new pg.Client({ connectionString: process.env.DATABASE_URL || "postgresql://avnadmin:YOUR_PASSWORD@pg-c9762e5-mohdzaid130399.l.aivencloud.com:13631/defaultdb?sslmode=require", ssl: { rejectUnauthorized: false } });
await client.connect();

const orderId = "64f01898-2ac7-4a78-a32c-0cc48229b763";

// Backdate order and ledger entries by 4 days for payout eligibility
// Check columns first
const { rows: cols } = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name='shopify_orders' AND column_name LIKE '%deliver%' OR column_name LIKE '%status%' AND table_name='shopify_orders'");
console.log("Delivery-related columns:", cols.map(c=>c.column_name));

// Get the order
const { rows: [order] } = await client.query("SELECT * FROM shopify_orders WHERE order_id=$1", [orderId]);
console.log("Order keys:", Object.keys(order).filter(k => k.includes('deliver') || k.includes('status') || k.includes('date') || k.includes('created') || k.includes('updated')));

// Backdate ledger + order updated_at
await client.query("UPDATE shopify_orders SET updated_at = NOW() - INTERVAL '4 days' WHERE order_id=$1", [orderId]);
await client.query("UPDATE ledger_entries SET created_at = NOW() - INTERVAL '4 days' WHERE reference_id=$1", [orderId]);
console.log("Backdated!");
console.log("Order delivered_at:", o.delivered_at);

await client.end();
