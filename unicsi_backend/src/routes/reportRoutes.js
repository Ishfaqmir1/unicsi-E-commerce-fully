import express from "express";
import { auth, requireRole } from "../middlewares/auth.js";
import {
  getDashboardOverview,
  getSalesReport,
  getSupplierPerformanceReport,
  getDropshipperPerformanceReport,
  getProductPerformanceReport,
  getPaymentReport,
  getShippingReport,
  getReturnNdrReport,
  getInventoryReport,
  getGstReport,
  getPlatformPnlReport,
  getOrderExportData,
  getAdminUnifiedAnalyticsOverview,
  exportAdminUnifiedAnalytics,
  exportAdminCustomReportWorkbook,
} from "../controllers/reportController.js";

const router = express.Router();

// All report routes require auth
router.use(auth);

// GET /reports/dashboard — Full dashboard overview
router.get("/dashboard", getDashboardOverview);

// GET /reports/sales — Sales report with time-series
router.get("/sales", getSalesReport);

// GET /reports/suppliers — Supplier performance report
router.get("/suppliers", getSupplierPerformanceReport);

// GET /reports/dropshippers — Dropshipper performance report
router.get("/dropshippers", getDropshipperPerformanceReport);

// GET /reports/products — Product performance report
router.get("/products", getProductPerformanceReport);

// GET /reports/payments — Payment & settlement report
router.get("/payments", getPaymentReport);

// GET /reports/shipping — Shipping & logistics report
router.get("/shipping", getShippingReport);

// GET /reports/returns — Return & NDR report
router.get("/returns", getReturnNdrReport);

// GET /reports/inventory — Inventory report
router.get("/inventory", getInventoryReport);

// GET /reports/gst — GST / tax report
router.get("/gst", getGstReport);

// GET /reports/pnl — Platform profit & loss report
router.get("/pnl", getPlatformPnlReport);
router.get("/analytics/overview", getAdminUnifiedAnalyticsOverview);

// GET /reports/export/orders — Export order data (CSV-ready)
router.get("/export/orders", getOrderExportData);
router.get("/export/analytics", exportAdminUnifiedAnalytics);
router.get("/export/custom", exportAdminCustomReportWorkbook);

export default router;
