import express from "express";
const router = express.Router();
import crypto from "crypto";
import axios from "axios";
import DropshipperController from "../controllers/dropshipperController.js";
import { auth, requireRole } from "../middlewares/auth.js";
import { verifyShopifyWebhook } from "../middlewares/shopifyWebhookVerify.js";
import { requireDropshipperKycApproved } from "../middlewares/dropshipperKyc.js";
import upload from "../middlewares/uploadMiddleware.js";
import {
  getDropshipperOwnReport,
  getDropshipperSalesTimeSeries,
  getDropshipperTopProducts,
} from "../controllers/reportController.js";
import { getWalletBalance } from "../services/paymentService.js";
import { LedgerEntry, Settlement } from "../models/index.js";
import { Op } from "sequelize";
import {
  validate,
  profileUpdateRules,
  changePasswordRules,
  bankDetailsRules,
  gstDetailsRules,
  validateWithJoi,
  bulkOrderSchema,
  dropshipperSourceRequestSchema,
} from "../utils/constant.js";

import { dropshipper_shopify_secretes } from "../models/index.js";

router.get(
  "/profile/personalDetails",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getProfile,
);
router.put(
  "/profile/personalDetails",
  auth,
  requireRole("RESELLER"),
  validate(profileUpdateRules),
  DropshipperController.updateProfile,
);
router.put(
  "/profile/changePassword",
  auth,
  requireRole("RESELLER", "ADMIN", "KEY_ACCOUNT_MANAGER"),
  validate(changePasswordRules),
  DropshipperController.changePassword,
);
router.get(
  "/kyc/status",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getKycStatus,
);
router.post(
  "/kyc/submit",
  auth,
  requireRole("RESELLER"),
  DropshipperController.submitKyc,
);

router.get(
  "/stores/bankAccountDetails",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getBankDetails,
);
router.post(
  "/stores/bankAccountDetails",
  auth,
  requireRole("RESELLER"),
  upload.fields([{ name: "bankDetailProof", maxCount: 1 }]),
  validate(bankDetailsRules),
  DropshipperController.saveBankDetails,
);
router.put(
  "/stores/bankAccountDetails",
  auth,
  requireRole("RESELLER"),
  upload.fields([{ name: "bankDetailProof", maxCount: 1 }]),
  validate(bankDetailsRules),
  DropshipperController.saveBankDetails,
);

router.get(
  "/stores/gstDetails",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getGstDetails,
);
router.post(
  "/stores/gstDetails",
  auth,
  requireRole("RESELLER"),
  upload.fields([
    { name: "gstCertificate", maxCount: 1 },
    { name: "panCardNumberImage", maxCount: 1 },
  ]),
  validate(gstDetailsRules),
  DropshipperController.saveGstDetails,
);
router.put(
  "/stores/gstDetails",
  auth,
  requireRole("RESELLER"),
  upload.fields([
    { name: "gstCertificate", maxCount: 1 },
    { name: "panCardNumberImage", maxCount: 1 },
  ]),
  validate(gstDetailsRules),
  DropshipperController.saveGstDetails,
);

// router.get(
//   "/shopify/connect",
//   auth,
//   requireRole("RESELLER"),
//   DropshipperController.connectShopify,
// );
// router.get(
//   "/shopify/callback",
//   auth,
//   requireRole("RESELLER"),
//   DropshipperController.callbackShopify,
// );
router.post(
  "/shopify/push-product",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.pushProductToShopify,
);
router.get(
  "/shopify/get-store",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getShopifyStore,
);
router.get(
  "/shopify/get-products",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getProducts,
);

router.post(
  "/bulk/orders",
  auth,
  requireDropshipperKycApproved,
  upload.fields([{ name: "paymentScreenshot", maxCount: 1 }]),
  validateWithJoi(bulkOrderSchema),
  DropshipperController.createBulkOrder,
);

router.get(
  "/bulk/orders/bank-details/:productId",
  auth,
  DropshipperController.getBulkOrderBankDetails,
);

router.get(
  "/admin/bank-details",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getAdminBankDetails,
);

router.post(
  "/source-requests",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  upload.fields([{ name: "productImage", maxCount: 1 }]),
  validateWithJoi(dropshipperSourceRequestSchema),
  DropshipperController.submitSourceRequest,
);

// shopify webhooks
router.post("/shopify/webhooks", express.raw({ type: "application/json" }), verifyShopifyWebhook, async (req, res) => {
  const topic = req.headers["x-shopify-topic"];
  const shop = req.headers["x-shopify-shop-domain"];

  const payload = req.body;

  console.log("Webhook topic:", topic);
  console.log("Shop:", shop);

  if (topic === "customers/data_request") {
    console.log("Customer data request", payload);
  }

  if (topic === "customers/redact") {
    console.log("Customer redact request", payload);
  }

  if (topic === "shop/redact") {
    console.log("Shop redact request", payload);
  }

  res.status(200).send("OK");
});

router.get("/products",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getAllDropshipperProducts
);

// Get products by category ID
router.get(
  "/products/category/:categoryId",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getProductsByCategoryId
);

router.get("/products/:product_id",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getDropshipperProductById
);

// const CLIENT_ID = process.env.SHOPIFY_CLIENT_ID;         // 88f9f8f6c5f90786868d2e9c822e2fee
// const CLIENT_SECRET = process.env.SHOPIFY_CLIENT_SECRET; // shpss_0b73e...
// const REDIRECT_URI = process.env.SHOPIFY_REDIRECT_URI;
// const FRONTEND_URL = process.env.SHOPIFY_FRONTEND_URL;
// const SCOPES = process.env.SHOPIFY_SCOPES;

// Step 1: frontend calls this to get the Shopify auth URL
router.get('/shopify/install', auth, requireRole("RESELLER"), requireDropshipperKycApproved, async (req, res) => {
  try {
    const { shop } = req.query;
    const { userId, role } = req.user;

    // 🔒 Validate input
    if (!shop) {
      return res.status(400).json({ error: 'shop is required' });
    }

    if (role !== "RESELLER") {
      return res.status(403).json({
        error: 'Only resellers can connect Shopify stores'
      });
    }

    // 🔑 Fetch Shopify credentials
    const secretKey = await dropshipper_shopify_secretes.findOne({
      where: { user_id: userId },
      attributes: ["shopify_client_id"]
    });

    const CLIENT_ID = secretKey?.shopify_client_id;

    if (!CLIENT_ID) {
      return res.status(500).json({
        error: "Client ID missing"
      });
    }

    // 🌍 Env variables
    const {
      SHOPIFY_SCOPES: SCOPES,
      SHOPIFY_REDIRECT_URI: REDIRECT_URI
    } = process.env;

    // 🔐 Generate state
    const state = crypto.randomBytes(16).toString('hex');
    // TODO: save state in DB/cache to verify later

    // 🔗 Build Shopify auth URL
    const authUrl = `https://${shop}/admin/oauth/authorize` +
      `?client_id=${CLIENT_ID}` +
      `&scope=${SCOPES}` +
      `&redirect_uri=${REDIRECT_URI}` +
      `&state=${state}`;

    return res.json({ authUrl });

  } catch (error) {
    console.error('Shopify Install Error:', error);

    return res.status(500).json({
      error: 'Something went wrong'
    });
  }
});

// Step 2: Shopify redirects here after merchant approves
router.get('/shopify/callback', auth, requireRole("RESELLER"), requireDropshipperKycApproved, async (req, res) => {
  const { shop, code, hmac, state } = req.query;
  const secretKey = await dropshipper_shopify_secretes.findOne({
    where: { user_id: req.user.userId },
    attributes: ["shopify_client_secret", "shopify_client_id"]
  });

  const CLIENT_SECRET = secretKey?.shopify_client_secret;
  const CLIENT_ID = secretKey?.shopify_client_id;

  if (!CLIENT_SECRET) {
    throw new Error("Client secret missing");
  }

  const FRONTEND_URL = process.env.SHOPIFY_FRONTEND_URL;

  // Verify HMAC
  const { hmac: _, ...rest } = req.query;
  const message = Object.keys(rest).sort().map(k => `${k}=${rest[k]}`).join('&');
  const digest = crypto.createHmac('sha256', CLIENT_SECRET).update(message).digest('hex');

  if (digest !== hmac) {
    return res.status(401).send('HMAC validation failed');
  }

  // Exchange code for access token
  const tokenRes = await axios.post(`https://${shop}/admin/oauth/access_token`, {
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    code,
  });

  const accessToken = tokenRes.data.access_token;

  // TODO: save { shop, accessToken } to your DB here
  // e.g. await ShopifyStore.upsert({ shop, access_token: accessToken });

  // Redirect merchant back to your frontend
  res.redirect(`${FRONTEND_URL}/marketplace/shopify-store-manager/?shop=${shop}&access_token=${accessToken}`);
});

router.post(
  "/shopify/secrets",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.saveShopifySecrets,
);
router.get(
  "/shopify/secrets",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getShopifySecrets,
);

router.get(
  "/shopify/access-token",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getShopifyAccessToken,
);
router.post(
  "/shopify/access-token",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.updateShopifyAccessToken,
);
router.put(
  "/shopify/access-token/:storeId",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.updateShopifyStoreDetails,
);
router.delete(
  "/shopify/access-token/:storeId",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.removeShopifyStore,
);
router.get(
  "/shopify/settings",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getShopifyManagerSettings,
);
router.put(
  "/shopify/settings",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.updateShopifyManagerSettings,
);


router.get(
  "/analytics/orders-overview",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getOrderAnalyticsOverview,
);


router.get(
  "/shopify/sync/orders",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.getShopifyOrdersAndSync,
);

//  
router.get(
  "/shopify/orders",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getDropshipperShopifyOrders,
);

router.put(
  "/shopify/orders/:orderId/confirm",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.confirmShopifyOrder,
);

router.post(
  "/shopify/orders/sync-confirmed",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.syncConfirmedOrders,
);

router.get("/shopify/orders/status/:status",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getShopifyOrdersByStatus
);

router.post(
  "/shopify/mrp-update",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.updateShopifyProductMRP,
);

router.get(
  "/shopify/product-history",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getShopifyProductHistory,
);

router.post(
  "/shopify/webhook/register",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.registerWebhook,
);

router.post(
  "/shopify/create-orders-webhook",
  express.raw({ type: "application/json" }),
  verifyShopifyWebhook,
  DropshipperController.createShopifyOrders.bind(DropshipperController)
);

// Unregister/delete webhooks
router.post(
  "/shopify/webhook/unregister",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.unregisterWebhook
);


// Optional: List all registered webhooks
router.get(
  "/shopify/webhooks",
  auth,
  requireRole("RESELLER"),
  DropshipperController.listWebhooks
);

// ─── Tracking ────────────────────────────────────────────────────────────────
router.get(
  "/shopify/orders/:orderId/track",
  auth,
  requireRole("RESELLER"),
  DropshipperController.trackOrder,
);

// ─── NDR Cases for Dropshipper ───────────────────────────────────────────────
router.get(
  "/ndr",
  auth,
  requireRole("RESELLER"),
  DropshipperController.getMyNdrCases,
);

router.put(
  "/ndr/:ndrId/respond",
  auth,
  requireRole("RESELLER"),
  requireDropshipperKycApproved,
  DropshipperController.respondToNdr,
);

// Dropshipper reports (scoped to own data)
router.get("/reports/overview", auth, requireRole("RESELLER"), getDropshipperOwnReport);
router.get("/reports/sales", auth, requireRole("RESELLER"), getDropshipperSalesTimeSeries);
router.get("/reports/top-products", auth, requireRole("RESELLER"), getDropshipperTopProducts);

// Dropshipper wallet balance
router.get("/wallet/balance", auth, requireRole("RESELLER"), async (req, res) => {
  try {
    const result = await getWalletBalance("reseller", req.user.userId);
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error("Error fetching dropshipper wallet:", error);
    res.status(500).json({ success: false, message: "Failed to fetch wallet balance" });
  }
});

// Dropshipper transaction history (ledger entries scoped to this reseller)
router.get("/wallet/transactions", auth, requireRole("RESELLER"), async (req, res) => {
  try {
    const { type, date_from, date_to } = req.query;
    const where = { entity_type: "reseller", entity_id: req.user.userId };
    if (type) where.reference_type = type;
    if (date_from || date_to) {
      where.created_at = {};
      if (date_from) where.created_at[Op.gte] = new Date(date_from);
      if (date_to) {
        const d = new Date(date_to);
        d.setHours(23, 59, 59, 999);
        where.created_at[Op.lte] = d;
      }
    }
    const entries = await LedgerEntry.findAll({ where, order: [["created_at", "DESC"]] });
    res.status(200).json({ success: true, data: entries });
  } catch (error) {
    console.error("Error fetching dropshipper transactions:", error);
    res.status(500).json({ success: false, message: "Failed to fetch transactions" });
  }
});

// Dropshipper settlements (payouts)
router.get("/wallet/settlements", auth, requireRole("RESELLER"), async (req, res) => {
  try {
    const { status, date_from, date_to } = req.query;
    const where = { entity_type: "seller", entity_id: req.user.userId };
    if (status) where.settlement_status = status;
    if (date_from || date_to) {
      where.created_at = {};
      if (date_from) where.created_at[Op.gte] = new Date(date_from);
      if (date_to) {
        const d = new Date(date_to);
        d.setHours(23, 59, 59, 999);
        where.created_at[Op.lte] = d;
      }
    }
    const settlements = await Settlement.findAll({ where, order: [["created_at", "DESC"]] });
    res.status(200).json({ success: true, data: settlements });
  } catch (error) {
    console.error("Error fetching dropshipper settlements:", error);
    res.status(500).json({ success: false, message: "Failed to fetch settlements" });
  }
});

export default router;
