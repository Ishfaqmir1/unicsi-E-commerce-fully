// Import dependencies and configuration
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import sequelize, { connectDB } from "./config/database.js";
import path from "path";
import { fileURLToPath } from "url";
import "./config/association.js";
import cookieParser from "cookie-parser";
import session from "express-session";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import all routes
import routes from "./routes/index.js";

// Import models so Sequelize is aware of them (must load before sync)
import User from "./models/User.js";
import AccessRole from "./models/access_role.js";
import OTP from "./models/OTP.js"; // NEW: include OTP model
import Category from "./models/Category.js";
import {
  ProductVideo,
  ShopifyOrder,
  SupplierBilti,
  DropshipperKyc,
  reseller_profile_details,
} from "./models/index.js";
import { dropshipper_shopify_secretes, } from "./models/dropshipper_shopify_secretes.js";
import { Order } from "./models/order.js";
import { ensureRbacSchema, seedAccessRoles } from "./controllers/rbacController.js";

// Initialize environment variables
dotenv.config();

// Initialize Express app
const app = express();

/* CORS CONFIGURATION:
   - Allows frontend from localhost:5173 (Vite dev)
   - Allows deployed frontend from unicse.pages.dev (production)
*/

app.use(
  cors({
    origin: [
      process.env.FRONTEND_URL1,
      process.env.FRONTEND_URL2,
      process.env.FRONTEND_URL3,
      process.env.FRONTEND_URL4,
      process.env.FRONTEND_URL5,
      process.env.FRONTEND_URL6,
      process.env.FRONTEND_URL7,
      process.env.FRONTEND_URL8,
    ],
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    credentials: true,
  }),
);

// Enable JSON parsing for incoming requests
// Skip JSON parsing for Shopify webhook (needs raw body for HMAC)
const jsonParser = express.json();
app.use((req, res, next) => {
  if (
    req.path === "/api/v1/dropshipper/shopify/create-orders-webhook" ||
    req.path === "/api/v1/dropshipper/shopify/webhooks"
  ) {
    return next();
  }
  jsonParser(req, res, next);
});
app.use(cookieParser());

// Global rate limiter — per IP + route group (skip webhooks)
// Isolates counters so supplier traffic doesn't block dropshipper/admin
const getRouteGroup = (path) => {
  if (path.includes("/suppliers")) return "supplier";
  if (path.includes("/dropshipper")) return "dropshipper";
  if (path.includes("/admin")) return "admin";
  if (path.includes("/auth")) return "auth";
  return "general";
};

const rateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === "production" ? 300 : 5000,
  message: { success: false, message: "Too many requests, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${getRouteGroup(req.originalUrl || req.path)}`,
});
app.use((req, res, next) => {
  const fullPath = req.originalUrl || req.path;
  if (
    fullPath.startsWith("/api/v1/webhooks/") ||
    fullPath.includes("create-orders-webhook") ||
    fullPath === "/api/v1/dropshipper/shopify/webhooks" ||
    fullPath.includes("/shopify/webhooks")
  ) {
    return next();
  }
  rateLimiter(req, res, next);
});

// Connect to PostgreSQL Database
connectDB();

if (!process.env.SESSION_SECRET && process.env.NODE_ENV === "production") {
  console.error(
    "⚠️ SESSION_SECRET is not set! Using fallback is insecure in production.",
  );
}
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-fallback-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 24 * 60 * 60 * 1000, // 1 day
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
    },
  }),
);

// Serve uploaded files (same folder as supplier product images: uploads/images)
const uploadsRoot = path.join(__dirname, "..", "uploads");
app.use("/uploads", express.static(uploadsRoot));

// TEMPORARY: Test order creation endpoint (dev only)
if (process.env.NODE_ENV !== "production") {
  // Custom single order with specific pricing
  app.post("/api/v1/test/create-single-order", async (req, res) => {
    try {
      const { ShopifyOrder } = await import("./models/index.js");
      const sequelize = (await import("./config/database.js")).default;
      const { transfer_price = 500, platform_fee = 20, shipping_charge = 100, selling_price = 800, qty = 1, title = "E2E Test Widget" } = req.body;

      const [suppliers] = await sequelize.query(`SELECT supplier_id FROM suppliers LIMIT 1`);
      const [dropshippers] = await sequelize.query(`SELECT user_id FROM "Users" WHERE role='RESELLER' LIMIT 1`);
      if (!suppliers.length || !dropshippers.length) return res.status(400).json({ success: false, message: "No supplier or dropshipper" });

      const supplierId = suppliers[0].supplier_id;
      const dropshipperId = dropshippers[0].user_id;
      const totalSelling = selling_price * qty;
      const costPrice = (transfer_price + platform_fee + shipping_charge) * qty;
      const supplierPayout = transfer_price * qty;
      const platformMargin = (platform_fee + shipping_charge) * qty;
      const dropshipperMargin = Math.max(totalSelling - costPrice, 0);
      const ts = Date.now();

      const order = await ShopifyOrder.create({
        shopify_order_id: `E2E-${ts}`,
        shopify_order_number: 90000 + Math.floor(Math.random() * 9999),
        shopify_order_name: `#E2E-TEST-${ts}`,
        dropshipper_id: dropshipperId,
        supplier_id: supplierId,
        items_json: [{ title, sku: "E2E-SKU", quantity: qty, price: String(selling_price), variantTitle: "Default" }],
        shipping_address: { first_name: "Test", last_name: "Customer", address1: "123 Test Street", city: "Delhi", province: "Delhi", zip: "110001", country: "India", phone: "9999999999" },
        billing_address: { first_name: "Test", last_name: "Customer", address1: "123 Test Street", city: "Delhi", province: "Delhi", zip: "110001", country: "India", phone: "9999999999" },
        customer_email: "test@e2e.com",
        customer_phone: "9999999999",
        customer_first_name: "Test",
        customer_last_name: "Customer",
        total_price: totalSelling,
        cost_price: costPrice,
        platform_margin: platformMargin,
        supplier_payout: supplierPayout,
        dropshipper_margin: dropshipperMargin,
        payment_method: "Prepaid",
        payment_status: "pending",
        currency: "INR",
        status: "Pending",
        dropshipper_order_status: "Confirmed",
      });

      return res.status(201).json({
        success: true,
        orderId: order.order_id,
        orderName: order.shopify_order_name,
        breakdown: { total_selling: totalSelling, cost_price: costPrice, supplier_payout: supplierPayout, platform_margin: platformMargin, dropshipper_margin: dropshipperMargin },
        pricing_per_unit: { transfer_price, platform_fee, shipping_charge, selling_price, bulk_price: transfer_price + platform_fee + shipping_charge },
        qty,
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  });

  app.post("/api/v1/test/create-orders", async (req, res) => {
    try {
      const { ShopifyOrder } = await import("./models/index.js");
      const { Op } = await import("sequelize");
      const sequelize = (await import("./config/database.js")).default;

      // Get a supplier and dropshipper
      const [suppliers] = await sequelize.query(
        `SELECT supplier_id FROM suppliers LIMIT 1`,
      );
      const [dropshippers] = await sequelize.query(
        `SELECT user_id FROM "Users" WHERE role='RESELLER' LIMIT 1`,
      );
      const [warehouses] = await sequelize.query(
        `SELECT warehouse_id, warehouse_code, name FROM warehouses WHERE is_active=true AND is_deleted=false LIMIT 3`,
      );

      if (!suppliers.length || !dropshippers.length) {
        return res
          .status(400)
          .json({
            success: false,
            message: "No supplier or dropshipper found",
          });
      }

      const supplierId = suppliers[0].supplier_id;
      const dropshipperId = dropshippers[0].user_id;

      const testOrders = [
        {
          shopify_order_id: `TEST-${Date.now()}-1`,
          shopify_order_number: 10001,
          shopify_order_name: "#TEST-10001",
          dropshipper_id: dropshipperId,
          supplier_id: supplierId,
          items_json: [
            {
              title: "Blue Polo T-Shirt",
              sku: "POLO-BLU-M",
              quantity: 2,
              price: "450",
              variantTitle: "M / Blue",
            },
          ],
          shipping_address: {
            first_name: "Rahul",
            last_name: "Sharma",
            address1: "42 MG Road, Sector 15",
            city: "Noida",
            province: "Uttar Pradesh",
            zip: "201301",
            country: "India",
            phone: "9876543210",
          },
          billing_address: {
            first_name: "Rahul",
            last_name: "Sharma",
            address1: "42 MG Road, Sector 15",
            city: "Noida",
            province: "Uttar Pradesh",
            zip: "201301",
            country: "India",
            phone: "9876543210",
          },
          customer_email: "rahul.test@gmail.com",
          customer_phone: "9876543210",
          customer_first_name: "Rahul",
          customer_last_name: "Sharma",
          total_price: 900,
          cost_price: 600,
          platform_margin: 50,
          supplier_payout: 600,
          dropshipper_margin: 250,
          payment_method: "Prepaid",
          payment_status: "pending",
          currency: "INR",
          status: "Pending",
          dropshipper_order_status: "Confirmed",
        },
        {
          shopify_order_id: `TEST-${Date.now()}-2`,
          shopify_order_number: 10002,
          shopify_order_name: "#TEST-10002",
          dropshipper_id: dropshipperId,
          supplier_id: supplierId,
          items_json: [
            {
              title: "Black Joggers",
              sku: "JOG-BLK-L",
              quantity: 1,
              price: "799",
              variantTitle: "L / Black",
            },
          ],
          shipping_address: {
            first_name: "Priya",
            last_name: "Verma",
            address1: "78 Lajpat Nagar",
            city: "New Delhi",
            province: "Delhi",
            zip: "110024",
            country: "India",
            phone: "8765432109",
          },
          billing_address: {
            first_name: "Priya",
            last_name: "Verma",
            address1: "78 Lajpat Nagar",
            city: "New Delhi",
            province: "Delhi",
            zip: "110024",
            country: "India",
            phone: "8765432109",
          },
          customer_email: "priya.verma@yahoo.com",
          customer_phone: "8765432109",
          customer_first_name: "Priya",
          customer_last_name: "Verma",
          total_price: 799,
          cost_price: 500,
          platform_margin: 50,
          supplier_payout: 500,
          dropshipper_margin: 249,
          payment_method: "COD",
          payment_status: "pending",
          currency: "INR",
          status: "Pending",
          dropshipper_order_status: "Confirmed",
        },
        {
          shopify_order_id: `TEST-${Date.now()}-3`,
          shopify_order_number: 10003,
          shopify_order_name: "#TEST-10003",
          dropshipper_id: dropshipperId,
          supplier_id: supplierId,
          items_json: [
            {
              title: "White Sneakers",
              sku: "SNK-WHT-42",
              quantity: 1,
              price: "1299",
              variantTitle: "42 / White",
            },
          ],
          shipping_address: {
            first_name: "Amit",
            last_name: "Patel",
            address1: "B-12, Shanti Nagar",
            city: "Mumbai",
            province: "Maharashtra",
            zip: "400001",
            country: "India",
            phone: "7654321098",
          },
          billing_address: {
            first_name: "Amit",
            last_name: "Patel",
            address1: "B-12, Shanti Nagar",
            city: "Mumbai",
            province: "Maharashtra",
            zip: "400001",
            country: "India",
            phone: "7654321098",
          },
          customer_email: "amit.patel@outlook.com",
          customer_phone: "7654321098",
          customer_first_name: "Amit",
          customer_last_name: "Patel",
          total_price: 1299,
          cost_price: 800,
          platform_margin: 75,
          supplier_payout: 800,
          dropshipper_margin: 424,
          payment_method: "Prepaid",
          payment_status: "pending",
          currency: "INR",
          status: "Pending",
          dropshipper_order_status: "Confirmed",
        },
      ];

      const created = [];
      for (const orderData of testOrders) {
        const order = await ShopifyOrder.create(orderData);
        created.push({
          order_id: order.order_id,
          name: order.shopify_order_name,
        });
      }

      return res
        .status(201)
        .json({ success: true, orders: created, warehouses });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  });

  // Simulate order delivery — moves order through Pending→Dispatched→In_Transit→Delivered + creates ledger
  app.post("/api/v1/test/deliver-order/:orderId", async (req, res) => {
    try {
      const { ShopifyOrder, LedgerEntry } = await import("./models/index.js");
      const { getPlatformFeeConfig } = await import("./services/paymentService.js");

      const order = await ShopifyOrder.findByPk(req.params.orderId);
      if (!order) return res.status(404).json({ success: false, message: "Order not found" });

      // Move through statuses
      order.status = "Delivered";
      order.dropshipper_order_status = "Closed";

      // Set payment status
      if (order.payment_method === "COD") {
        order.payment_status = "cod_collected";
      } else {
        order.payment_status = "remitted";
      }

      // Create ledger entries for all parties
      const existing = await LedgerEntry.findOne({ where: { reference_id: order.order_id } });
      if (!existing) {
        const supplierPayout = Number(order.supplier_payout) || 0;
        const platformMargin = Number(order.platform_margin) || 0;
        const dropshipperMargin = Number(order.dropshipper_margin) || 0;

        const entries = [];
        if (platformMargin > 0) {
          entries.push(await LedgerEntry.create({
            reference_type: "commission",
            reference_id: order.order_id,
            entity_type: "platform",
            entity_id: null,
            transaction_type: "credit",
            amount: platformMargin,
            description: `Platform margin for order ${order.shopify_order_name}`,
          }));
        }
        if (supplierPayout > 0) {
          entries.push(await LedgerEntry.create({
            reference_type: "order",
            reference_id: order.order_id,
            entity_type: "supplier",
            entity_id: order.supplier_id,
            transaction_type: "credit",
            amount: supplierPayout,
            description: `Supplier payout for order ${order.shopify_order_name}`,
          }));
        }
        if (dropshipperMargin > 0) {
          entries.push(await LedgerEntry.create({
            reference_type: "order",
            reference_id: order.order_id,
            entity_type: "reseller",
            entity_id: order.dropshipper_id,
            transaction_type: "credit",
            amount: dropshipperMargin,
            description: `Dropshipper margin for order ${order.shopify_order_name}`,
          }));
        }

        await order.save();
        return res.json({ success: true, message: "Order delivered + ledger entries created", order_id: order.order_id, entries: entries.length });
      }

      await order.save();
      return res.json({ success: true, message: "Order delivered (ledger already existed)", order_id: order.order_id });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  });

  // Quick test of payout data (dev only)
  app.get("/api/v1/test/payout-check", async (req, res) => {
    try {
      const { getWalletStats, getWalletList, getTransactionStats, getTransactionList,
              getSupplierPayoutStats, getSupplierPayoutList, getSettlementStats } = await import("./utils/adminFunc.js");
      const results = {};
      results.walletStats = await getWalletStats();
      results.walletList = await getWalletList();
      results.transactionStats = await getTransactionStats();
      results.transactionList = await getTransactionList({ query: {} });
      results.supplierPayoutStats = await getSupplierPayoutStats();
      results.supplierPayoutList = await getSupplierPayoutList();
      results.settlementStats = await getSettlementStats();
      return res.json(results);
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message, stack: error.stack });
    }
  });

  // Simulate RTO on an order (dev only)
  app.post("/api/v1/test/rto-order/:orderId", async (req, res) => {
    try {
      const { ShopifyOrder, LedgerEntry } = await import("./models/index.js");
      const { getWalletBalance } = await import("./services/paymentService.js");
      const { processTrackingUpdate } = await import("./services/trackingWebhookService.js");

      const order = await ShopifyOrder.findByPk(req.params.orderId);
      if (!order) return res.status(404).json({ success: false, message: "Order not found" });

      // Set rto_charges for the test
      const rtoCharges = Number(req.body.rto_charges) || 50;
      order.rto_charges = rtoCharges;
      if (!order.tracking_number) order.tracking_number = `TEST-RTO-${Date.now()}`;
      await order.save();

      // Get wallet balances BEFORE RTO
      const beforePlatform = await getWalletBalance("platform", null);
      const beforeSupplier = await getWalletBalance("supplier", order.supplier_id);
      const beforeReseller = await getWalletBalance("reseller", order.dropshipper_id);

      // Get existing ledger entries for this order
      const existingEntries = await LedgerEntry.findAll({
        where: { reference_id: order.order_id },
        raw: true,
      });

      // Process RTO via webhook handler
      const rtoResult = await processTrackingUpdate({
        awb: order.tracking_number,
        courier_status: "rto_delivered",
        remarks: "Test RTO simulation",
      });

      // Get wallet balances AFTER RTO
      const afterPlatform = await getWalletBalance("platform", null);
      const afterSupplier = await getWalletBalance("supplier", order.supplier_id);
      const afterReseller = await getWalletBalance("reseller", order.dropshipper_id);

      // Get new ledger entries created by RTO
      const allEntries = await LedgerEntry.findAll({
        where: { reference_id: order.order_id },
        raw: true,
      });
      const newEntries = allEntries.filter(
        e => !existingEntries.find(ex => ex.ledger_id === e.ledger_id)
      );

      // Reload order
      await order.reload();

      return res.json({
        success: true,
        order: {
          order_id: order.order_id,
          status: order.status,
          payment_status: order.payment_status,
          rto_charges: order.rto_charges,
        },
        rtoResult,
        walletImpact: {
          platform: { before: beforePlatform, after: afterPlatform, change: afterPlatform.balance - beforePlatform.balance },
          supplier: { before: beforeSupplier, after: afterSupplier, change: afterSupplier.balance - beforeSupplier.balance },
          reseller: { before: beforeReseller, after: afterReseller, change: afterReseller.balance - beforeReseller.balance },
        },
        existingEntriesBeforeRto: existingEntries.length,
        newRtoEntries: newEntries,
        allEntries,
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message, stack: error.stack });
    }
  });
}

// Mount routes (handles all /api/auth/... and other endpoints)
app.use("/api/v1/", routes);

// Basic test route
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    timestamp: new Date().toISOString(),
    service: "Unicsi Backend API",
  });
});

// not found route
app.use((req, res) => {
  res.status(404).json({
    status: "error",
    message: "Route not found",
  });
});

// error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    status: "error",
    message: "Internal server error",
  });
});

// Start Express server immediately (no blocking on sync)
const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () =>
  console.log(`✅ Server running on port ${PORT}`),
);
// Keep the process alive (prevent idle pool from draining the event loop)
server.keepAliveTimeout = 65000;

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `❌ Port ${PORT} is already in use. Kill the other process or use a different port.`,
    );
  } else {
    console.error("❌ Server error:", err.message);
  }
  process.exit(1);
});


// Sync DB in background with retry logic
async function syncModels(retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      // Add Hold to status enums if not already present
      await sequelize
        .query(
          `
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'Hold' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_shopify_orders_status')) THEN
            ALTER TYPE "enum_shopify_orders_status" ADD VALUE 'Hold';
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'Hold' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_shopify_orders_dropshipper_order_status')) THEN
            ALTER TYPE "enum_shopify_orders_dropshipper_order_status" ADD VALUE 'Hold';
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'KEY_ACCOUNT_MANAGER' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_Users_role')) THEN
            ALTER TYPE "enum_Users_role" ADD VALUE 'KEY_ACCOUNT_MANAGER';
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'PREDEFINED' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_access_roles_type')) THEN
            ALTER TYPE "enum_access_roles_type" ADD VALUE 'PREDEFINED';
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'CUSTOM' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_access_roles_type')) THEN
            ALTER TYPE "enum_access_roles_type" ADD VALUE 'CUSTOM';
          END IF;
        END $$;
      `).catch(e => console.log("⚠️ Enum migration note:", e.message));
      //  await Order.sync({ alter: true });
       await AccessRole.sync({ alter: true });
       await ensureRbacSchema();
       await seedAccessRoles();
       await SupplierBilti.sync({ alter: true });
       
       const { AdminActivityLog } = await import("./models/index.js");
       await AdminActivityLog.sync({ alter: true });

       // await DropshipperKyc.sync({ alter: true });
       // await reseller_profile_details.sync({ alter: true });
      // Tables already created — do not run sync again
      // await sequelize.sync({ force: true });
      console.log("✅ Orders table ready");
      // Ensure new columns exist (sync may silently skip them on FK issues)
      const safeCols = [
        ["shopify_orders", "cost_price", "DECIMAL(10,2)"],
        ["shopify_orders", "platform_margin", "DECIMAL(10,2)"],
        ["shopify_orders", "supplier_payout", "DECIMAL(10,2)"],
        ["shopify_orders", "payment_method", "VARCHAR(50)"],
        ["shopify_orders", "payment_status", "VARCHAR(50) DEFAULT 'pending'"],
        ["shopify_orders", "awb_code", "VARCHAR(100)"],
        ["shopify_order_items", "cost_price", "DECIMAL(10,2)"],
        ["ndr_cases", "awb", "VARCHAR(100)"],
      ];
      for (const [table, col, type] of safeCols) {
        try {
          await sequelize.query(
            `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${col}" ${type}`,
          );
        } catch (_) {
          /* column may already exist */
        }
      }

            console.log("Column migration verified");
      return;
    } catch (err) {
      console.error(
        `❌ Sync attempt ${attempt}/${retries} failed:`,
        err.message,
      );
      if (attempt < retries) {
        const delay = attempt * 5000;
        console.log(`   Retrying sync in ${delay / 1000}s...`);
        await new Promise((r) => setTimeout(r, delay));
      } else {
        console.error(
          "❌ All sync attempts failed. Server running but DB schema may be stale.",
        );
      }
    }
  }
}

// async function syncModels(retries = 3) {
//   for (let attempt = 1; attempt <= retries; attempt++) {
//     try {
//       // 1. Handle Enum Migrations First
//       await sequelize
//         .query(
//           `
//         DO $$ BEGIN
//           IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'Hold' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_shopify_orders_status')) THEN
//             ALTER TYPE "enum_shopify_orders_status" ADD VALUE 'Hold';
//           END IF;
//           IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'Hold' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_shopify_orders_dropshipper_order_status')) THEN
//             ALTER TYPE "enum_shopify_orders_dropshipper_order_status" ADD VALUE 'Hold';
//           END IF;
//           IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'KEY_ACCOUNT_MANAGER' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_Users_role')) THEN
//             ALTER TYPE "enum_Users_role" ADD VALUE 'KEY_ACCOUNT_MANAGER';
//           END IF;
//           IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'PREDEFINED' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_access_roles_type')) THEN
//             ALTER TYPE "enum_access_roles_type" ADD VALUE 'PREDEFINED';
//           END IF;
//           IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'CUSTOM' AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'enum_access_roles_type')) THEN
//             ALTER TYPE "enum_access_roles_type" ADD VALUE 'CUSTOM';
//           END IF;
//         END $$;
//       `).catch(e => console.log("⚠️ Enum migration note:", e.message));

//       // 2. Sync Parent Tables (Fixes: relation "Users" does not exist)
//       console.log(`⏳ Sync attempt ${attempt}: Altering core schemas...`);
      
//       await User.sync({ alter: true });
//       await Category.sync({ alter: true });
      
//       // 3. Sync Dependent Tables
//       await AccessRole.sync({ alter: true });
//       await ensureRbacSchema();
//       await seedAccessRoles();
//       await SupplierBilti.sync({ alter: true });
      
//       const { AdminActivityLog } = await import("./models/index.js");
//       await AdminActivityLog.sync({ alter: true });

//       // If you have a Warehouse model, sync it here to fix: relation "warehouses" does not exist
//       // await Warehouse.sync({ alter: true });

//       console.log("✅ Database schema synchronized successfully");

//       // 4. Ensure specific columns exist (Safety Check)
//       const safeCols = [
//         ["shopify_orders", "cost_price", "DECIMAL(10,2)"],
//         ["shopify_orders", "platform_margin", "DECIMAL(10,2)"],
//         ["shopify_orders", "supplier_payout", "DECIMAL(10,2)"],
//         ["shopify_orders", "payment_method", "VARCHAR(50)"],
//         ["shopify_orders", "payment_status", "VARCHAR(50) DEFAULT 'pending'"],
//         ["shopify_orders", "awb_code", "VARCHAR(100)"],
//         ["shopify_order_items", "cost_price", "DECIMAL(10,2)"],
//         ["ndr_cases", "awb", "VARCHAR(100)"],
//       ];

//       for (const [table, col, type] of safeCols) {
//         try {
//           await sequelize.query(
//             `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${col}" ${type}`,
//           );
//         } catch (_) {
//           // Column likely exists or table doesn't exist yet
//         }
//       }

//       console.log("✅ Column migration verified");
//       return; 

//     } catch (err) {
//       console.error(
//         `❌ Sync attempt ${attempt}/${retries} failed:`,
//         err.message,
//       );
//       if (attempt < retries) {
//         const delay = attempt * 5000;
//         console.log(`   Retrying sync in ${delay / 1000}s...`);
//         await new Promise((r) => setTimeout(r, delay));
//       } else {
//         console.error(
//           "❌ All sync attempts failed. Server running but DB schema may be stale.",
//         );
//       }
//     }
//   }
// }
syncModels();

