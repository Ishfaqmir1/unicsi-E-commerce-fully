import 'dotenv/config';
import { Sequelize } from 'sequelize';
import fs from 'fs';

const sslValue = fs.readFileSync('./ca.pem');

const seq = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    dialect: 'postgres',
    port: process.env.DB_PORT,
    logging: false,
    dialectOptions: {
      ssl: {
        require: true,
        rejectUnauthorized: false,
        ca: sslValue,
      },
    },
  }
);

try {
  // Check current state
  const [ledger] = await seq.query('SELECT COUNT(*) as cnt FROM ledger_entries');
  console.log('ledger_entries count:', ledger[0].cnt);

  // If previous bad backfill exists (all supplier=0), clean it up
  if (Number(ledger[0].cnt) > 0) {
    const [badEntries] = await seq.query("SELECT COUNT(*) as cnt FROM ledger_entries WHERE entity_type = 'supplier' AND amount = 0");
    if (Number(badEntries[0].cnt) > 0) {
      console.log('Found bad entries with supplier=0, cleaning up...');
      await seq.query("DELETE FROM ledger_entries");
      console.log('Cleaned. Re-running backfill...');
    } else {
      console.log('Ledger entries look correct. Skipping backfill.');
      await seq.close();
      process.exit(0);
    }
  }

  // Get delivered orders
  const [delivered] = await seq.query(`
    SELECT order_id, shopify_order_name, total_price, supplier_payout,
           platform_margin, payment_method, supplier_id, dropshipper_id,
           cost_price, items_json
    FROM shopify_orders WHERE status = 'Delivered'
  `);

  if (!delivered.length) {
    console.log('No delivered orders to backfill.');
    await seq.close();
    process.exit(0);
  }

  // Get platform fee config
  const [config] = await seq.query("SELECT setting_value FROM platform_settings WHERE setting_key = 'PAYMENT_CONFIG'");
  const platformFeePct = config.length ? (JSON.parse(config[0].setting_value)?.platformFeePct || 5) : 5;
  console.log('Platform fee %:', platformFeePct);

  for (const order of delivered) {
    // Check if already backfilled
    const [existing] = await seq.query(`SELECT ledger_id FROM ledger_entries WHERE reference_id = '${order.order_id}' LIMIT 1`);
    if (existing.length) {
      console.log(`  ${order.shopify_order_name}: already has ledger entries, skipping`);
      continue;
    }

    let supplierPayout = Number(order.supplier_payout) || 0;
    let platformMargin = Number(order.platform_margin) || 0;

    // If not computed, try cost_price or items_json
    if (!supplierPayout) {
      if (order.cost_price) {
        supplierPayout = Number(order.cost_price);
        platformMargin = Math.round(supplierPayout * (platformFeePct / 100) * 100) / 100;
      } else if (order.items_json && Array.isArray(order.items_json)) {
        for (const item of order.items_json) {
          const tp = Number(item.costPrice) || 0;
          const pFee = Math.round(tp * (platformFeePct / 100) * 100) / 100;
          supplierPayout += tp * (item.quantity || 1);
          platformMargin += pFee * (item.quantity || 1);
        }
      } else {
        // Fallback: lookup from product_variants via order items
        const [items] = await seq.query(`SELECT sku, quantity FROM shopify_order_items WHERE order_id = '${order.order_id}'`);
        for (const item of items) {
          if (item.sku) {
            const [variants] = await seq.query(`SELECT price FROM product_variants WHERE sku = '${item.sku}' LIMIT 1`);
            if (variants.length) {
              const tp = Number(variants[0].price) || 0;
              const pFee = Math.round(tp * (platformFeePct / 100) * 100) / 100;
              supplierPayout += tp * (item.quantity || 1);
              platformMargin += pFee * (item.quantity || 1);
            }
          }
        }
      }
      // Update order
      await seq.query(`UPDATE shopify_orders SET supplier_payout = ${supplierPayout}, platform_margin = ${platformMargin}, payment_method = COALESCE(payment_method, 'COD') WHERE order_id = '${order.order_id}'`);
    }

    const totalPrice = Number(order.total_price) || 0;
    const dropshipperMargin = Math.max(totalPrice - supplierPayout - platformMargin, 0);

    console.log(`  ${order.shopify_order_name}: total=₹${totalPrice}, supplier=₹${supplierPayout}, platform=₹${platformMargin}, dropshipper=₹${dropshipperMargin}`);

    // Create ledger entries
    if (platformMargin > 0) {
      await seq.query(`INSERT INTO ledger_entries (ledger_id, reference_type, reference_id, entity_type, entity_id, transaction_type, amount, description, created_at, updated_at) VALUES (gen_random_uuid(), 'commission', '${order.order_id}', 'platform', NULL, 'credit', ${platformMargin}, 'Platform margin for order ${order.shopify_order_name}', NOW(), NOW())`);
    }
    if (supplierPayout > 0) {
      await seq.query(`INSERT INTO ledger_entries (ledger_id, reference_type, reference_id, entity_type, entity_id, transaction_type, amount, description, created_at, updated_at) VALUES (gen_random_uuid(), 'order', '${order.order_id}', 'supplier', '${order.supplier_id}', 'credit', ${supplierPayout}, 'Supplier payout for order ${order.shopify_order_name}', NOW(), NOW())`);
    }
    if (dropshipperMargin > 0) {
      await seq.query(`INSERT INTO ledger_entries (ledger_id, reference_type, reference_id, entity_type, entity_id, transaction_type, amount, description, created_at, updated_at) VALUES (gen_random_uuid(), 'order', '${order.order_id}', 'reseller', '${order.dropshipper_id}', 'credit', ${dropshipperMargin}, 'Dropshipper margin for order ${order.shopify_order_name}', NOW(), NOW())`);
    }
  }

  // Final count
  const [final] = await seq.query('SELECT COUNT(*) as cnt FROM ledger_entries');
  console.log('\n✅ Backfill complete. Ledger entries:', final[0].cnt);

  await seq.close();
} catch(e) {
  console.error('Error:', e.message);
  await seq.close();
}
