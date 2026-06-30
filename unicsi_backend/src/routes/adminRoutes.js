import express from "express";
const router = express.Router();
import SuperAdminController from "../controllers/superAdminController.js";
import { auth, requireRole } from "../middlewares/auth.js";
import { loadAccessRole, requireAdminPageForPath, requireAdminPage } from "../middlewares/rbac.js";
import RbacController from "../controllers/rbacController.js";
import { auditLogger } from "../middlewares/auditLogger.js";
import {
  validateWithJoi,
  bulkOrderConfigSchema,
  bulkOrderPaymentRejectSchema,
  adminBankDetailsCreateSchema,
  adminBankDetailsPatchSchema,
} from "../utils/constant.js";
import logisticsRoutes from "./logisticsRoutes.js";
import ndrRoutes from "./ndrRoutes.js";
import returnOrderRoutes from "./returnOrderRoutes.js";
import reportRoutes from "./reportRoutes.js";
import upload from "../middlewares/uploadMiddleware.js";
import {
  createCategory,
  updateCategory,
  deactivateCategory,
  deleteCategoryPermanent,
  uploadCategoryImage,
} from "../controllers/categoryController.js";
import {
  listContactQueries,
  updateContactQuery,
} from "../controllers/contactQueryController.js";
import multer from "multer";
import {
  getFraudRtoRiskOverview,
  updateFraudRtoRiskThresholds,
  updateFraudRtoRiskOverride,
} from "../controllers/fraudRtoRiskController.js";
import {
  getRtoPenaltyOverview,
  updateRtoPenaltyAction,
  updateRtoPenaltyRule,
} from "../controllers/rtoPenaltyController.js";
import {
  getCategoryPricingOverview,
  getGlobalCommissionOverview,
  getMarginCapsOverview,
  getSupplierOverrideOverview,
  updateCategoryPricingRule,
  updateGlobalCommissionRates,
  updateMarginCapRule,
  updateSupplierOverride,
} from "../controllers/pricingCommissionController.js";
import {
  getSmartPricingOverview,
  updateSmartPricingProduct,
  updateSmartPricingSettings,
  upsertSmartPricingCategoryRule,
} from "../controllers/smartPricingController.js";

import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
// import Order from "../models/Order.js";
// import { CsvUploadError } from "../models/csvUploadError.js";
import sequelize from "../config/database.js";
import fs from "fs";
import path from "path";

/** Multer wrapper so invalid file types return 400 JSON instead of 500 */
const uploadSingleCategoryImage = (req, res, next) => {
  upload.single("image")(req, res, (err) => {
    if (err) {
      return res
        .status(400)
        .json({ success: false, message: err.message || "Invalid file" });
    }
    next();
  });
};

router.use(auth);
router.use(requireRole("ADMIN"));
router.use(loadAccessRole);
router.get("/access/permissions", RbacController.getPermissionCatalog);
router.use(requireAdminPageForPath);
router.use(auditLogger);
router.get("/access/roles", RbacController.listRoles);
router.post("/access/roles", RbacController.createRole);
router.patch("/access/roles/:role_id", RbacController.updateRole);
router.delete("/access/roles/:role_id", RbacController.deleteRole);
router.get("/access/members", RbacController.listMembers);
router.post("/access/members", RbacController.createMember);
router.patch("/access/members/:user_id", RbacController.updateMember);
router.delete("/access/members/:user_id", RbacController.deleteMember);
router.get("/access/activity-logs", RbacController.listActivityLogs);

router.get("/contact-queries", listContactQueries);
router.patch("/contact-queries/:query_id", updateContactQuery);

router.get(
  "/dashboard/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getDashboardStats,
);

router.get(
  "/analytics/fraud-rto-risk",
  auth,
  requireRole("ADMIN"),
  getFraudRtoRiskOverview,
);

router.put(
  "/analytics/fraud-rto-risk/thresholds",
  auth,
  requireRole("ADMIN"),
  updateFraudRtoRiskThresholds,
);

router.put(
  "/analytics/fraud-rto-risk/override",
  auth,
  requireRole("ADMIN"),
  updateFraudRtoRiskOverride,
);

router.get(
  "/analytics/rto-penalties",
  auth,
  requireRole("ADMIN"),
  getRtoPenaltyOverview,
);

router.patch(
  "/analytics/rto-penalties/rules/:rule_key",
  auth,
  requireRole("ADMIN"),
  updateRtoPenaltyRule,
);

router.patch(
  "/analytics/rto-penalties/:ledger_id",
  auth,
  requireRole("ADMIN"),
  updateRtoPenaltyAction,
);

router.get(
  "/analytics/pricing/global",
  auth,
  requireRole("ADMIN"),
  getGlobalCommissionOverview,
);

router.patch(
  "/analytics/pricing/global",
  auth,
  requireRole("ADMIN"),
  updateGlobalCommissionRates,
);

router.get(
  "/analytics/pricing/category",
  auth,
  requireRole("ADMIN"),
  getCategoryPricingOverview,
);

router.patch(
  "/analytics/pricing/category/:category_id",
  auth,
  requireRole("ADMIN"),
  updateCategoryPricingRule,
);

router.get(
  "/analytics/pricing/margins",
  auth,
  requireRole("ADMIN"),
  getMarginCapsOverview,
);

router.patch(
  "/analytics/pricing/margins/:category_id",
  auth,
  requireRole("ADMIN"),
  updateMarginCapRule,
);

router.get(
  "/analytics/pricing/overrides",
  auth,
  requireRole("ADMIN"),
  getSupplierOverrideOverview,
);

router.patch(
  "/analytics/pricing/overrides/:supplier_id",
  auth,
  requireRole("ADMIN"),
  updateSupplierOverride,
);

router.get(
  "/analytics/smart-pricing",
  auth,
  requireRole("ADMIN"),
  getSmartPricingOverview,
);

router.patch(
  "/analytics/smart-pricing/settings",
  auth,
  requireRole("ADMIN"),
  updateSmartPricingSettings,
);

router.patch(
  "/analytics/smart-pricing/categories/:category_id",
  auth,
  requireRole("ADMIN"),
  upsertSmartPricingCategoryRule,
);

router.patch(
  "/analytics/smart-pricing/products/:variant_id",
  auth,
  requireRole("ADMIN"),
  updateSmartPricingProduct,
);
const uploadBulkOrder = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "text/csv" || file.originalname.endsWith(".csv")) {
      cb(null, true);
    } else {
      cb(new Error("Only CSV files are allowed."));
    }
  },
});

router.get(
  "/config/bulk-order",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getBulkOrderConfig,
);

router.get(
  "/orders",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getAdminOrderManagement,
);

router.patch(
  "/orders/:order_id/reassign",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.reassignAdminOrderSupplier,
);

router.patch(
  "/orders/:order_id/cancel",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.cancelAdminOrderFromShopify,
);

router.post(
  "/config/bulk-order",
  auth,
  requireRole("ADMIN"),
  validateWithJoi(bulkOrderConfigSchema),
  SuperAdminController.CreateBulkOrderConfig,
);

router.put(
  "/config/bulk-order",
  auth,
  requireRole("ADMIN"),
  validateWithJoi(bulkOrderConfigSchema),
  SuperAdminController.upsertBulkOrderConfig,
);

router.get(
  "/products/get-pending-products",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getPendingProducts,
);
router.get(
  "/products/pending/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getPendingStats,
);
router.get(
  "/products/get-live-products",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getLiveProducts,
);
router.get(
  "/products/live/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getLiveProductsStats,
);
router.get(
  "/products/rejected/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getRejectedStats,
);
router.get(
  "/products/rejected",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getRejectedProducts,
);
router.get(
  "/products/:product_id",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getProductById,
);
router.delete(
  "/products/:product_id",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.archiveLiveProduct,
);
router.delete(
  "/products/:product_id/rejected",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.deleteRejectedProduct,
);
router.post(
  "/products/:product_id/approve",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.approveProduct,
);
router.post(
  "/products/:product_id/reject",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.rejectProduct,
);
router.put(
  "/products/update-product",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.updateProduct,
);
router.put(
  "/products/:product_id/status",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.updateLiveProductStatus,
);
router.put(
  "/products/:product_id/modified/:variant_id",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.modifiedProducts,
);

// get all supplier
router.get(
  "/get-all-suppliers",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getAllSupplier,
);

router.patch(
  "/suppliers/:supplier_id/block",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.blockSupplier,
);

router.delete(
  "/suppliers/:supplier_id",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.deleteSupplier,
);

// supplier kyc verification
router.get(
  "/get-all-kyc-verifications",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.supplierKycVerification,
);

// supplier verify
router.post(
  "/supplier-verify",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.verifySupplier,
);

// supplier reject
router.post(
  "/supplier/kyc/reject",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.rejectSupplierProof,
);

router.patch(
  "/bulk-orders/:order_id/verify-payment",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.verifyBulkOrderPayment,
);

router.patch(
  "/bulk-orders/:order_id/reject-payment",
  auth,
  requireRole("ADMIN"),
  validateWithJoi(bulkOrderPaymentRejectSchema),
  SuperAdminController.rejectBulkOrderPayment,
);

router.get(
  "/bulk-orders",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getAllBulkOrders,
);

router.get(
  "/bulk-orders/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getBulkOrderStats,
);

router.patch(
  "/bulk-orders/:order_id/status",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.updateBulkOrderStatus,
);

router.post(
  "/bank-details",
  auth,
  requireRole("ADMIN"),
  validateWithJoi(adminBankDetailsCreateSchema),
  SuperAdminController.createAdminBankDetails,
);

router.patch(
  "/bank-details",
  auth,
  requireRole("ADMIN"),
  validateWithJoi(adminBankDetailsPatchSchema),
  SuperAdminController.updateAdminBankDetails,
);
// payouts - supplier
router.get(
  "/payouts/suppliers/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getSupplierPayoutStats,
);
router.get("/payouts/suppliers", auth, requireRole("ADMIN"), SuperAdminController.getSupplierPayoutList);

// payouts - partner (reseller)
router.get(
  "/payouts/partners/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getPartnerPayoutStats,
);
router.get("/payouts/partners", auth, requireRole("ADMIN"), SuperAdminController.getPartnerPayoutList);

// payouts - settlement reports
router.get(
  "/payouts/settlements/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getSettlementStats,
);
router.get("/payouts/settlements", auth, requireRole("ADMIN"), SuperAdminController.getSettlementList);

// payouts - transaction history
router.get(
  "/payouts/transactions/stats",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getTransactionStats,
);
router.get("/payouts/transactions", auth, requireRole("ADMIN"), SuperAdminController.getTransactionList);

// payouts - wallet management
router.get("/payouts/wallet/stats", auth, requireRole("ADMIN"), SuperAdminController.getWalletStats);
router.get("/payouts/wallet", auth, requireRole("ADMIN"), SuperAdminController.getWalletList);
router.get(
  "/payouts/wallet/:entityType/:entityId",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getEntityWalletBalance,
);

// payouts - settlement actions
router.post("/payouts/settlements", auth, requireRole("ADMIN"), SuperAdminController.createSettlement);
router.patch(
  "/payouts/settlements/:id/process",
  auth,
  requireRole("ADMIN"),
  upload.single("paymentProof"),
  SuperAdminController.processSettlement,
);
router.post("/payouts/cod-remit", auth, requireRole("ADMIN"), SuperAdminController.markCodRemitted);

// payment config
router.get("/payment-config", auth, requireRole("ADMIN"), SuperAdminController.getPaymentConfig);
router.put("/payment-config", auth, requireRole("ADMIN"), SuperAdminController.updatePaymentConfig);

// platform manual payment (UPI / bank) — shown to suppliers; configured here
router.get(
  "/platform-collection-account",
  SuperAdminController.getPlatformCollectionAccount,
);
router.put(
  "/platform-collection-account",
  SuperAdminController.updatePlatformCollectionAccount,
);
router.delete(
  "/platform-collection-account",
  SuperAdminController.deletePlatformCollectionAccount,
);
router.post(
  "/platform-collection-account/qr",
  upload.single("qrCode"),
  SuperAdminController.uploadPlatformCollectionQr,
);
router.delete(
  "/platform-collection-account/qr",
  SuperAdminController.deletePlatformCollectionQr,
);

router.use("/logistics", logisticsRoutes);
router.use("/ndr", ndrRoutes);
router.use("/returns", returnOrderRoutes);
router.use("/reports", reportRoutes);

// Categories (Super Admin only) — static paths before :id
router.post(
  "/categories/upload-image",
  auth,
  requireRole("ADMIN"),
  uploadSingleCategoryImage,
  uploadCategoryImage,
);
router.post("/categories", auth, requireRole("ADMIN"), createCategory);
router.put("/categories/:id", auth, requireRole("ADMIN"), updateCategory);
router.delete(
  "/categories/:id/permanent",
  auth,
  requireRole("ADMIN"),
  deleteCategoryPermanent,
);
router.delete(
  "/categories/:id",
  auth,
  requireRole("ADMIN"),
  deactivateCategory,
);

router.patch(
  "/bulk-orders/bilti/:biltiId/status",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.reviewBilti,
);
router.get(
  "/bulk-orders/bilti",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getBiltiUploads,
);

router.get(
  "/support/tickets",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getSupportTickets,
);
router.get(
  "/support/tickets/:ticket_id",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getSupportTicketById,
);
router.patch(
  "/support/tickets/:ticket_id",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.updateSupportTicket,
);

//Get all resellers
router.get(
  "/get-all-resellers",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getAllResellers,
);

router.get(
  "/dropshippers/kyc-verifications",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getAllDropshipperKycVerifications,
);

router.post(
  "/dropshipper/kyc/verify",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.verifyDropshipperKyc,
);

router.post(
  "/dropshipper/kyc/reject",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.rejectDropshipperKyc,
);

router.get(
  "/dropshippers/shopify-stores",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getAdminShopifyStores,
);

router.get(
  "/dropshippers/shopify-stores/:store_id",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getAdminShopifyStoreDetail,
);

router.patch(
  "/dropshippers/shopify-stores/:store_id/status",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.updateAdminShopifyStoreStatus,
);

//Update reseller status (block/activate)
router.patch(
  "/resellers/:reseller_id/status",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.updateResellerStatus,
);

router.post(
  "/resellers/upload-bulk-order",
  auth,
  requireRole("ADMIN"),
  uploadBulkOrder.single("file"),
  SuperAdminController.uploadCsv,
);

// GET /api/admin/resellers/bulk-order-template → download blank CSV template
router.get(
  "/resellers/bulk-order-template",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.downloadBulkOrderTemplate,
);

// GET /api/admin/resellers/errors   → list all error history (latest first)
router.get(
  "/resellers/errors",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getErrorHistory,
);

// GET /api/admin/resellers/uploads/:id → get upload details
router.get(
  "/resellers/uploads/:id",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getUploadDetail,
);

// GET /api/admin/resellers/uploads/:id/preview → preview errors before download
router.get(
  "/resellers/uploads/:id/preview",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getUploadErrorPreview,
);

// GET /api/admin/resellers/errors/:id/download → download error CSV for a specific upload
router.get(
  "/resellers/errors/:id/download",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.downloadErrorCsv,
);

// GET /api/admin/resellers/uploads/:id/download → download success/error CSV for a specific upload
router.get(
  "/resellers/uploads/:id/download",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.downloadUploadCsv,
);

// GET /api/admin/reseller/download/:filename → direct CSV file download
router.get(
  "/reseller/download/:filename",
  auth,
  requireRole("ADMIN"),
  (req, res) => {
    const safeFilename = path.basename(req.params.filename);
    const filePath = path.join(
      path.resolve("uploads/bulk-orders"),
      safeFilename,
    );

    if (!fs.existsSync(filePath)) {
      return res
        .status(404)
        .json({ success: false, message: "File not found" });
    }

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeFilename}"`,
    );
    return res.sendFile(path.resolve(filePath));
  },
);

// router.get(
//   "/resellers/bulk-order-uploads/:supplier_id",
//   auth,
//   requireRole("ADMIN"),
//   SuperAdminController.getBulkOrderUploads,
// );

router.delete(
  "/resellers/bulk-order-uploads/:supplier_id/all",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.deleteAllBulkOrderUploads,
);

router.get(
  "/resellers/bulk-order-uploads/:supplier_id/history",
  auth,
  requireRole("ADMIN"),
  SuperAdminController.getSupplierUploadHistory
);

export default router;
