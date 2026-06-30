require('dotenv').config();
const { Client } = require('pg');

(async () => {
  const c = new Client({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: { rejectUnauthorized: false },
  });
  await c.connect();
  const r = await c.query(
    `SELECT order_id, status, dropshipper_order_status 
     FROM shopify_orders 
     WHERE supplier_id = '0f215f29-401b-40af-9b2f-6e5afd699f9a' 
     ORDER BY created_at DESC LIMIT 5`
  );
  console.table(r.rows);
  await c.end();
})();
