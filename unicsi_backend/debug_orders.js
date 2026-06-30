import 'dotenv/config';
import { Sequelize } from 'sequelize';
import fs from 'fs';

const seq = new Sequelize(
  process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASSWORD,
  { host: process.env.DB_HOST, dialect: 'postgres', port: process.env.DB_PORT, logging: false,
    dialectOptions: { ssl: { require: true, rejectUnauthorized: false, ca: fs.readFileSync('./ca.pem') } } }
);

try {
  // Check shopify_orders columns
  const [cols] = await seq.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'shopify_orders' ORDER BY ordinal_position");
  console.log('shopify_orders columns:', cols.map(c => c.column_name).join(', '));

  // Check one delivered order's full data
  const [orders] = await seq.query("SELECT * FROM shopify_orders WHERE status = 'Delivered' LIMIT 1");
  if (orders.length) {
    const o = orders[0];
    console.log('\nSample delivered order:');
    console.log('  order_id:', o.order_id);
    console.log('  total_price:', o.total_price);
    console.log('  line_items:', o.line_items ? JSON.stringify(o.line_items).substring(0, 200) : 'NULL');
    console.log('  variant_id:', o.variant_id);
    console.log('  sku:', o.sku);
    console.log('  product_id:', o.product_id);
    console.log('  quantity:', o.quantity);
  }

  // Check if there's a variant for any of these orders
  const [variants] = await seq.query("SELECT variant_id, sku, price FROM product_variants LIMIT 5");
  console.log('\nSample product_variants:', JSON.stringify(variants));

  await seq.close();
} catch(e) {
  console.error('Error:', e.message);
  await seq.close();
}
