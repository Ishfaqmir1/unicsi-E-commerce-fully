import express from "express";
const router = express.Router();
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import upload from "../middlewares/uploadMiddleware.js";
import uploadSupport from "../middlewares/supportUploadMiddleware.js";
import { auth } from "../middlewares/auth.js";

import supplierController from "../controllers/supplierController.js";
import {
  sendOtpHandler,
  verifyOtpHandler,
  signup,
} from "../controllers/authController.js";
import {
  getSupplierOwnReport,
  getSupplierSalesTimeSeries,
  getSupplierTopProducts,
  exportSupplierReport,
  getReportDownloadHistory,
} from "../controllers/reportController.js";
import { validate, changePasswordRules } from "../utils/constant.js";
import { getWalletBalance } from "../services/paymentService.js";
import { LedgerEntry, Settlement } from "../models/index.js";
import { Op } from "sequelize";

// Rate limiters for supplier auth endpoints
// Already scoped to /suppliers routes, but add IP key for clarity
const supplierAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { message: "Too many attempts, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:supplier`,
});

const supplierOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { message: "Too many OTP requests, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:supplier:${req.body?.email || "unknown"}`,
});


// 🔹 Keep helper functions (tumhara code)
// 🔹 Helper middleware
const uploadSupportAttachments = (req, res, next) => {
  uploadSupport.array("attachments", 5)(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, error: err.message || "Invalid attachment" });
    }
    next();
  });
};

const uploadProductMedia = (req, res, next) => {
  upload.fields([
    { name: "images", maxCount: 10 },
    { name: "videos", maxCount: 5 },
  ])(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        error: err.message || "Invalid product media file",
      });
    }
    next();
  });
};

const uploadSupplierGstDocuments = (req, res, next) => {
  upload.fields([
    { name: "gstCertificate", maxCount: 1 },
    { name: "panCardFrontImage", maxCount: 1 },
    { name: "panCardBackImage", maxCount: 1 },
    { name: "adharCardFrontImage", maxCount: 1 },
    { name: "adharCardBackImage", maxCount: 1 },
  ])(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        error: err.message || "Invalid GST document upload",
      });
    }
    next();
  });
};

// 🔹 Auth routes
router.post("/send-otp", supplierOtpLimiter, sendOtpHandler);
router.post("/verify-otp", supplierOtpLimiter, verifyOtpHandler);
router.post("/register", supplierAuthLimiter, signup);

// 🔹 Login/logout
router.post("/login", supplierAuthLimiter, supplierController.supplier_login);
router.post("/logout", supplierController.supplier_logout);

// 🔹 Products (ONLY ONE VERSION)
router.post(
  "/stores/products",
  auth,
  uploadProductMedia,
  supplierController.add_products
);

// profile
router.get(
  "/profile/personalDetails",
  auth,
  supplierController.supplier_profile,
);
router.put(
  "/profile/personalDetails",
  auth,
  supplierController.supplier_personal_details,
);
router.put(
  "/profile/changePassword",
  auth,
  validate(changePasswordRules),
  supplierController.supplier_change_password,
);
router.get("/kyc/status", auth, supplierController.supplier_kyc_status);
router.post("/kyc/submit", auth, supplierController.supplier_submit_kyc);

// support tickets
router.get("/support/tickets", auth, supplierController.get_support_tickets);
router.get(
  "/support/tickets/:ticket_id",
  auth,
  supplierController.get_support_ticket_by_id,
);
router.post(
  "/support/tickets",
  auth,
  uploadSupportAttachments,
  supplierController.create_support_ticket,
);

// platform payment instructions (wallet / manual pay to Unicsi)
router.get(
  "/platform-payment-details",
  auth,
  supplierController.get_platform_payment_details,
);

//bank account
router.get(
  "/stores/bankAccountDetails",
  auth,
  supplierController.get_bank_account_details,
);
router.post(
  "/stores/bankAccountDetails",
  auth,
  supplierController.supplier_bank_account_details,
);
router.put(
  "/stores/bankAccountDetails",
  auth,
  supplierController.update_bank_account_details,
);

//gst details
router.post(
  "/stores/gstDetails",
  auth,
  uploadSupplierGstDocuments,
  supplierController.add_gst_details,
);
router.get("/stores/gstDetails", auth, supplierController.get_gst_details);

// supplier
router.get("/getAllSupplier", auth, supplierController.getAllSupplier);

//products
router.post(
  "/stores/products",
  auth,
uploadProductMedia,
supplierController.add_products
);
router.get("/stores/products", auth, supplierController.get_products);

router.get(
  "/stores/products/bulk-price-reminders",
  auth,
  supplierController.get_bulk_price_refresh_reminders,
);

router.get(
  "/source-requests/submitted",
  auth,
  supplierController.get_submitted_source_requests,
);
router.get("/bulk-orders", auth, supplierController.get_supplier_bulk_orders);
router.get(
  "/stores/products/:product_id",
  auth,
  supplierController.get_single_product,
);
router.put(
  "/stores/products/:product_id",
  auth,
  uploadProductMedia,
  supplierController.update_product,
);

router.delete(
  "/stores/products/:product_id",
  auth,
  supplierController.delete_product,
);
router.post(
  "/stores/products/:product_id/variants",
  auth,
  upload.array("images", 10),
  supplierController.add_product_variants,
);
router.post(
  "/stores/variants/:variant_id/images",
  upload.array("images", 10),
  auth,
  supplierController.add_product_images,
);

//warehouse
router.post("/stores/warehouses", auth, supplierController.create_warehouse);
router.put(
  "/stores/warehouses/:warehouse_id",
  auth,
  supplierController.update_warehouse,
);
router.get("/stores/warehouses", auth, supplierController.get_warehouse);
router.delete(
  "/stores/warehouses/:warehouse_id",
  auth,
  supplierController.delete_warehouse,
);
// toggle warehouse active/inactive
router.put(
  "/stores/warehouses/:warehouse_id/toggle",
  auth,
  supplierController.toggle_warehouse_status,
);

// inventory
router.post("/stores/inventory", auth, supplierController.create_inventory);
router.get(
  "/stores/inventory/sku/:sku",
  auth,
  supplierController.get_inventory,
);
router.get(
  "/stores/inventory",
  auth,
  supplierController.get_inventory_by_filter,
); //in-stock, out-of-stock, all,
router.put(
  "/stores/inventory/:sku",
  auth,
  supplierController.update_inventory_stock,
);
router.delete(
  "/stores/inventory/:sku",
  auth,
  supplierController.delete_inventory,
);

router.get(
  "/admin/bank-details",
  auth,
  supplierController.get_admin_bank_details,
);

router.post(
  "/upload-bilti",
  auth,
  upload.array("biltiImages", 10),
  supplierController.bilti_upload,
);

router.get(
  "/stores/shopify-orders",
  auth,
  supplierController.get_all_orders_for_supplier,
);

router.put(
  "/stores/shopify-orders/:orderId/status",
  auth,
  supplierController.update_order_status,
);

router.put(
  "/stores/bulk-orders/:orderId/status",
  auth,
  supplierController.update_bulk_order_status,
);

// router.post("/stores/uploadProducts", supplierController.supplier_products);

// create shipment process
router.post(
  "/stores/create-shipment",
  auth,
  supplierController.create_shipment,
);

router.post(
  "/stores/generate-label",
  auth,
  supplierController.generate_shipping_label,
);

router.post(
  "/stores/bulk-orders/generate-label",
  auth,
  supplierController.generate_bulk_order_shipping_label,
);

// Supplier reports (scoped to own data)
router.get("/reports/overview", auth, getSupplierOwnReport);
router.get("/reports/sales", auth, getSupplierSalesTimeSeries);
router.get("/reports/top-products", auth, getSupplierTopProducts);
router.get("/reports/export", auth, exportSupplierReport);
router.get("/reports/download-history", auth, getReportDownloadHistory);

// NDR cases for this supplier
router.get("/stores/ndr-cases", auth, supplierController.get_ndr_cases);

router.post(
  "/stores/add-warehouse/logistic",
  auth,
  supplierController.add_logistic_details_to_warehouse,
);
router.post("/stores/state", auth, supplierController.get_state_by_country);
router.post("/stores/city", auth, supplierController.get_city_by_state);

// Supplier wallet balance
router.get("/wallet/balance", auth, async (req, res) => {
  try {
    const result = await getWalletBalance("supplier", req.user.supplierId);
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error("Error fetching supplier wallet:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch wallet balance" });
  }
});

router.get(
  "/bulk-order-uploads/:supplier_id",
  auth,
  supplierController.getBulkOrderUploads,
);
// Supplier transaction history (ledger entries scoped to this supplier)
router.get("/wallet/transactions", auth, async (req, res) => {
  try {
    const { type, date_from, date_to } = req.query;
    const where = { entity_type: "supplier", entity_id: req.user.supplierId };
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
    const entries = await LedgerEntry.findAll({
      where,
      order: [["created_at", "DESC"]],
    });
    res.status(200).json({ success: true, data: entries });
  } catch (error) {
    console.error("Error fetching supplier transactions:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch transactions" });
  }
});

// Supplier settlements (payouts)
router.get("/wallet/settlements", auth, async (req, res) => {
  try {
    const { status, date_from, date_to } = req.query;
    const where = { entity_type: "supplier", entity_id: req.user.supplierId };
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
    const settlements = await Settlement.findAll({
      where,
      order: [["created_at", "DESC"]],
    });
    res.status(200).json({ success: true, data: settlements });
  } catch (error) {
    console.error("Error fetching supplier settlements:", error);
    res
      .status(500)
      .json({ success: false, message: "Failed to fetch settlements" });
  }
});

export const update_bulk_order_status = async (req) => {
  try {
    const { supplierId, role } = req.user;
    const { orderId } = req.params;
    const { status } = req.body;

    // Auth checks
    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required!" };
    }

    if (!status) {
      return { success: false, error: "Status is required!" };
    }

    // Find the BulkOrderUpload record
    const order = await BulkOrderUpload.findOne({
      where: { order_id: orderId, supplier_id: supplierId },
    });

    if (!order) {
      return { success: false, error: "Bulk order not found!" };
    }

    // Transition validation
    const terminalStatuses = ["Delivered", "Cancelled", "Refunded"];
    const isCancelOrRefund = ["Cancelled", "Refunded", "Hold"].includes(status);

    if (terminalStatuses.includes(order.status)) {
      return {
        success: false,
        error: `Order is already '${order.status}' and cannot be changed`,
      };
    }

    const allowedNext = SUPPLIER_STATUS_TRANSITIONS[order.status];

    if (!isCancelOrRefund && (!allowedNext || !allowedNext.includes(status))) {
      return {
        success: false,
        error: `Cannot transition from '${order.status}' to '${status}'`,
      };
    }

    // Apply status
    order.status = status;

    // Mirror dropshipper status if mapping exists
    const dropshipperStatus = SUPPLIER_TO_DROPSHIPPER_STATUS[status];
    if (dropshipperStatus) {
      order.dropshipper_order_status = dropshipperStatus;
    }

    // Handle delivery-specific logic
    if (status === "Delivered") {
      await createDeliveryLedgerForOrder(order);
      order.payment_status =
        order.payment_method === "COD" ? "cod_collected" : "remitted";
    }

    await order.save();

    return {
      success: true,
      message: `Bulk order updated to ${status}`,
      data: order,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export default router;

// import express from "express";
// const router = express.Router();
// // import { auth, requireRole } from "../middlewares/auth";
// import supplierController from "../controllers/supplierController";
// // import supplierFnc from "../utils/supplierFnc";

// router.post("/send-otp", supplierController.supplier_send_otp);
// router.post("/verify-otp", supplierController.supplier_verify_otp);
// router.post("/signup", supplierController.supplier_signup);
// router.post("/login", supplierController.supplier_login);
// // router.get("/profile", auth, requireRole("supplier"), supplierController.supplier_profile);
// // router.put("/profile", auth, requireRole("supplier"), supplierController.supplier_update_profile);
// // router.put("/password", auth, requireRole("supplier"), supplierController.supplier_update_password);

// export default router;
