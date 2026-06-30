import sequelize from "./config/database.js";

const cols = [
  { name: "cost_price", type: "DECIMAL(10,2)" },
  { name: "platform_margin", type: "DECIMAL(10,2)" },
  { name: "supplier_payout", type: "DECIMAL(10,2)" },
  { name: "payment_method", type: "VARCHAR(50)" },
  { name: "payment_status", type: "VARCHAR(50) DEFAULT 'pending'" },
  { name: "awb_code", type: "VARCHAR(100)" },
];

async function migrate() {
  try {
    await sequelize.authenticate();
    console.log("Connected to DB");

    // ── shopify_orders columns ──────────────────────────────────────────────
    for (const col of cols) {
      try {
        await sequelize.query(
          `ALTER TABLE shopify_orders ADD COLUMN IF NOT EXISTS "${col.name}" ${col.type}`
        );
        console.log(`✅ Added column: shopify_orders.${col.name}`);
      } catch (e) {
        console.log(`⚠️ shopify_orders.${col.name}: ${e.message}`);
      }
    }

    // Also add cost_price to shopify_order_items if missing
    try {
      await sequelize.query(
        `ALTER TABLE shopify_order_items ADD COLUMN IF NOT EXISTS "cost_price" DECIMAL(10,2)`
      );
      console.log("✅ Added cost_price to shopify_order_items");
    } catch (e) {
      console.log(`⚠️ shopify_order_items.cost_price: ${e.message}`);
    }

    // Add awb to ndr_cases if missing
    try {
      await sequelize.query(
        `ALTER TABLE ndr_cases ADD COLUMN IF NOT EXISTS "awb" VARCHAR(100)`
      );
      console.log("✅ Added awb to ndr_cases");
    } catch (e) {
      console.log(`⚠️ ndr_cases.awb: ${e.message}`);
    }

    try {
      await sequelize.query(
        `ALTER TABLE supplier_gst_details ALTER COLUMN "pan_image" DROP NOT NULL`
      );
      console.log("✅ Fixed supplier_gst_details.pan_image → DROP NOT NULL");
    } catch (e) {
      // Column may already be nullable or not exist — both are fine
      console.log(`ℹ️  supplier_gst_details.pan_image: ${e.message}`);
    }

    const gstCols = [
      { name: "pan_front_image", type: "VARCHAR(255)" },
      { name: "pan_back_image",  type: "VARCHAR(255)" },
      { name: "andhar_front_image", type: "VARCHAR(255)" },
      { name: "andhar_back_image",  type: "VARCHAR(255)" },
    ];
    for (const col of gstCols) {
      try {
        await sequelize.query(
          `ALTER TABLE supplier_gst_details ADD COLUMN IF NOT EXISTS "${col.name}" ${col.type}`
        );
        console.log(`✅ Added column: supplier_gst_details.${col.name}`);
      } catch (e) {
        console.log(`⚠️ supplier_gst_details.${col.name}: ${e.message}`);
      }
    }

    console.log("\n✅ Migration complete!");
    process.exit(0);
  } catch (e) {
    console.error("❌ Migration failed:", e.message);
    process.exit(1);
  }
}

migrate();
