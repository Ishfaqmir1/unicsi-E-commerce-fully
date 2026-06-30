import {
  getPendingProducts,
  getPendingStats,
  getProductById,
  approveProduct as approveProductFn,
  rejectProduct as rejectProductFn,
  modifiedProducts as modifiedProductsFn,
  updateProduct as updateProductAdmin,
  getAllSupplier,
  blockSupplierByAdmin,
  deleteSupplierByAdmin,
  supplierKycVerification,
  verifySupplier,
  rejectSupplierProof,
  getLiveProducts,
  getLiveProductsStats,
  updateLiveProductStatus as updateLiveProductStatusFn,
  archiveLiveProduct,
  getRejectedProducts,
  getRejectedStats,
  deleteOrResubmitRejectedProduct,
  getSupplierPayoutStats,
  getSupplierPayoutList,
  getPartnerPayoutStats,
  getPartnerPayoutList,
  getSettlementStats,
  getSettlementList,
  getTransactionStats,
  getTransactionList,
  getWalletStats,
  getWalletList,
  createAdminBankDetails as createAdminBankDetailsFn,
  updateAdminBankDetails as updateAdminBankDetailsFn,
  getAllResellers,
  updateResellerStatus as updateResellerStatusFn,
  getDashboardStats as getDashboardStatsFn,
  getAllDropshipperKycVerifications,
  verifyDropshipperKyc,
  rejectDropshipperKyc,
  getAdminSupportTickets,
  getAdminSupportTicketById,
  updateAdminSupportTicket,
  getAdminOrderManagement as getAdminOrderManagementFn,
  reassignAdminOrderSupplier as reassignAdminOrderSupplierFn,
  cancelAdminOrderFromShopify as cancelAdminOrderFromShopifyFn,
  getAdminShopifyStores as getAdminShopifyStoresFn,
  getAdminShopifyStoreDetail as getAdminShopifyStoreDetailFn,
  updateAdminShopifyStoreStatus as updateAdminShopifyStoreStatusFn,
} from "../utils/adminFunc.js";
import {
  getPlatformCollectionAccount,
  upsertPlatformCollectionAccount,
  setPlatformCollectionQrFromUpload,
  clearPlatformCollectionQr,
  deletePlatformCollectionAccount as destroyPlatformCollectionAccount,
} from "../utils/platformCollectionAccount.js";
import { Op } from "sequelize";
import {
  createSettlement,
  processSettlement,
  markCodRemitted,
  getWalletBalance,
  getPlatformFeeConfig,
} from "../services/paymentService.js";

import { admin_bank_details } from "../models/index.js";
import {
  Order,
  Payment,
  Product,
  PlatformSetting,
  Reseller,
  User,
  SupplierBilti,
  BulkOrderUpload,
  CsvUploadError,
  BulkUploadHistory
} from "../models/index.js";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import sequelize from "../config/database.js";
import fs from "fs";
import path from "path";

const UPLOAD_DIR = path.resolve("uploads/bulk-orders");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

class SuperAdminController {
  FIELD_MAP = [
    // --- existing required fields (unchanged) ---
    {
      csv: "*External Order Id",
      key: "external_order_id",
      required: true,
      type: "string",
    },
    {
      csv: "*Product name",
      key: "product_name",
      required: true,
      type: "string",
    },
    {
      csv: "*Product SKU Id",
      key: "product_sku_id",
      required: true,
      type: "string",
    },
    {
      csv: "*Product quantity",
      key: "product_quantity",
      required: true,
      type: "integer",
    },
    {
      csv: "*Product price",
      key: "product_price",
      required: true,
      type: "decimal",
    },
    {
      csv: "*Product tax rate (in %)",
      key: "product_tax_rate",
      required: true,
      type: "decimal",
    },
    {
      csv: "*Payment method",
      key: "payment_method",
      required: true,
      type: "enum",
      values: ["Prepaid", "COD"],
    },
    {
      csv: "*Customer name",
      key: "customer_name",
      required: true,
      type: "string",
    },
    {
      csv: "*Customer mobile no",
      key: "customer_mobile_no",
      required: true,
      type: "string",
    },
    {
      csv: "*Address line 1",
      key: "address_line_1",
      required: true,
      type: "string",
    },
    {
      csv: "*Customer pincode",
      key: "customer_pincode",
      required: true,
      type: "string",
    },
    {
      csv: "*Weight of the Package (in Kgs)",
      key: "package_weight_kg",
      required: true,
      type: "decimal",
    },
    {
      csv: "*Warehouse Id",
      key: "warehouse_id",
      required: true,
      type: "string",
    },

    // --- ADD: optional fields that exist in the DB table ---
    {
      csv: "Product hsn code",
      key: "product_hsn_code",
      required: false,
      type: "string",
    },
    {
      csv: "Product discount",
      key: "product_discount",
      required: false,
      type: "decimal",
    },
    { csv: "COD Amount", key: "cod_amount", required: false, type: "decimal" },
    {
      csv: "Customer email",
      key: "customer_email",
      required: false,
      type: "string",
    },
    {
      csv: "Customer alternate no",
      key: "customer_alternate_no",
      required: false,
      type: "string",
    },
    {
      csv: "Address line 2",
      key: "address_line_2",
      required: false,
      type: "string",
    },
    {
      csv: "*Customer city",
      key: "customer_city",
      required: true,
      type: "string",
    },
    {
      csv: "*Customer state",
      key: "customer_state",
      required: true,
      type: "string",
    },
    { csv: "Package Id", key: "package_id", required: false, type: "string" },
    {
      csv: "Package Length (in cms)",
      key: "package_length_cm",
      required: false,
      type: "decimal",
    },
    {
      csv: "Package Width (in cms)",
      key: "package_width_cm",
      required: false,
      type: "decimal",
    },
    {
      csv: "Package Height (in cms)",
      key: "package_height_cm",
      required: false,
      type: "decimal",
    },
    {
      csv: "RTO Warehouse Id",
      key: "rto_warehouse_id",
      required: false,
      type: "string",
    },
    {
      csv: "E-waybill Number",
      key: "e_waybill_number",
      required: false,
      type: "string",
    },
    {
      csv: "Supplier Id",
      key: "supplier_id",
      required: false,
      type: "string",
    },
  ];

  getAllBulkOrders = async (req, res) => {
    try {
      const { paymentStatus, orderStatus, page = 1, limit = 20, search } = req.query;
      const where = { order_type: "BULK" };

      if (search?.trim()) {
        where[Op.or] = [
          { customer_name: { [Op.iLike]: `%${search.trim()}%` } },
          { invoice_number: { [Op.iLike]: `%${search.trim()}%` } },
          { transaction_reference: { [Op.iLike]: `%${search.trim()}%` } },
        ];
      }

      if (paymentStatus) {
        where.payment_status = paymentStatus;
      }

      if (orderStatus) {
        where.order_status = orderStatus;
      }

      const safePage = Math.max(Number(page) || 1, 1);
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const offset = (safePage - 1) * safeLimit;

      const count = Number(await Order.count({ where })) || 0;
      const rows = await Order.findAll({
        where,
        order: [["createdAt", "DESC"]],
        limit: safeLimit,
        offset,
      });
      // return res.status(200).json({ count, orders: rows });

      const orderIds = rows.map((order) => order.order_id);

      const productIds = [
        ...new Set(rows.map((order) => order.product_id).filter(Boolean)),
      ];
      // return res.status(200).json({ productIds });
      const payments = orderIds.length
        ? await Payment.findAll({
            where: { order_id: orderIds },
            order: [["created_at", "DESC"]],
          })
        : [];

      // return res.status(200).json({ payments });

      const products = productIds.length
        ? await Product.findAll({
            where: { product_id: productIds },
            attributes: ["product_id", "title"],
          })
        : [];

      const productTitleById = new Map(
        products.map((product) => [product.product_id, product.title]),
      );

      const resellerIds = [
        ...new Set(rows.map((o) => o.reseller_id).filter(Boolean)),
      ];
      const resellerNameById = new Map();
      const resellerUserIdByResellerId = new Map();
      if (resellerIds.length) {
        const resellerRows = await Reseller.findAll({
          where: { reseller_id: resellerIds },
          attributes: ["reseller_id", "user_id"],
        });
        const userIds = [
          ...new Set(resellerRows.map((r) => r.user_id).filter(Boolean)),
        ];
        const users = userIds.length
          ? await User.findAll({
              where: { user_id: userIds },
              attributes: ["user_id", "name", "email"],
            })
          : [];
        const userById = new Map(users.map((u) => [u.user_id, u]));
        for (const r of resellerRows) {
          resellerUserIdByResellerId.set(r.reseller_id, r.user_id || null);
          const u = r.user_id ? userById.get(r.user_id) : null;
          const label = u?.name?.trim() || u?.email?.trim() || null;
          resellerNameById.set(r.reseller_id, label);
        }
      }

      const latestPaymentByOrder = new Map();
      for (const payment of payments) {
        if (!latestPaymentByOrder.has(payment.order_id)) {
          latestPaymentByOrder.set(payment.order_id, payment);
        }
      }

      const orders = rows.map((order) => {
        const latestPayment = latestPaymentByOrder.get(order.order_id);
        const orderProductFromDetails = Array.isArray(order.orderDetails)
          ? order.orderDetails[0]
          : null;
        const fallbackTitleFromDetails =
          orderProductFromDetails && typeof orderProductFromDetails === "object"
            ? orderProductFromDetails.title || null
            : null;

        // return orders;
        return {
          orderId: order.order_id,
          invoiceNumber: order.invoice_number,
          product_id: order.product_id || null,
          productId: order.product_id,
          productTitle:
            productTitleById.get(order.product_id) || fallbackTitleFromDetails,
          supplierId: order.supplier_id,
          resellerId: order.reseller_id,
          resellerUserId: resellerUserIdByResellerId.get(order.reseller_id) || null,
          resellerName: resellerNameById.get(order.reseller_id) || null,
          quantity: order.quantity,
          customerName: order.customer_name,
          customerPhone: order.customer_phone,
          customerEmail: order.user_business_details?.customerEmail || null,
          deliveryAddress: order.shipping_address,
          totalPayable: order.total_payable,
          orderStatus: order.order_status,
          paymentStatus: order.payment_status,
          transactionReference:
            order.transaction_reference ||
            latestPayment?.transaction_ref ||
            null,
          submittedAt: order.createdAt,
          paymentProof: latestPayment
            ? {
                paymentId: latestPayment.payment_id,
                paymentMode: latestPayment.payment_mode,
                amount: latestPayment.amount,
                screenshotUrl: latestPayment.payment_screenshot_url,
                verificationStatus: latestPayment.verification_status,
                rejectedReason: latestPayment.rejection_reason || null,
                createdAt: latestPayment.createdAt,
              }
            : null,
        };
      });

      return res.status(200).json({
        success: true,
        data: {
          count,
          page: safePage,
          limit: safeLimit,
          orders,
        },
      });
    } catch (error) {
      console.error("Error fetching bulk orders:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to fetch bulk orders",
      });
    }
  };

  getBulkOrderStats = async (req, res) => {
    try {
      const pendingReviewCount = await Order.count({
        where: { order_type: "BULK", payment_status: "PROOF_SUBMITTED" },
      });
      const confirmedCount = await Order.count({
        where: { order_type: "BULK", order_status: "Confirmed" },
      });
      const shippedCount = await Order.count({
        where: { order_type: "BULK", order_status: "Shipped" },
      });

      const pendingBiltiCount = await SupplierBilti.count({
        where: { status: "pending" },
      });

      // Calculate total pending payout for delivered orders that haven't been paid out
      // (Assuming payment_status VERIFIED and order_status Delivered is the criteria,
      // and there is no explicit payout status field yet, we'll approximate).
      const deliveredOrders = await Order.findAll({
        where: { order_type: "BULK", order_status: "Delivered" },
        attributes: ["total_payable"],
      });

      const totalPendingPayout = deliveredOrders.reduce((sum, order) => sum + (Number(order.total_payable) || 0), 0);

      return res.status(200).json({
        success: true,
        data: {
          pendingReview: pendingReviewCount,
          confirmed: confirmedCount,
          shipped: shippedCount,
          pendingBilti: pendingBiltiCount,
          totalPendingPayout,
        },
      });
    } catch (error) {
      console.error("Error fetching bulk order stats:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to fetch bulk order stats",
      });
    }
  };

  updateBulkOrderStatus = async (req, res) => {
    try {
      const { order_id } = req.params;
      const { status } = req.body;

      if (!["Shipped", "Delivered", "Cancelled"].includes(status)) {
        return res.status(400).json({
          success: false,
          error: "Invalid status. Allowed values: Shipped, Delivered, Cancelled",
        });
      }

      const order = await Order.findOne({ where: { order_id, order_type: "BULK" } });

      if (!order) {
        return res.status(404).json({ success: false, error: "Bulk order not found" });
      }

      order.order_status = status;
      await order.save();

      return res.status(200).json({
        success: true,
        message: `Order status updated to ${status} successfully`,
        data: order,
      });
    } catch (error) {
      console.error("Error updating bulk order status:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to update bulk order status",
      });
    }
  };

  getBulkOrderConfig = async (_req, res) => {
    try {
      const config = await PlatformSetting.findOne({
        where: { setting_key: "BULK_ORDER_CONFIG" },
      });

      return res.status(200).json({
        success: true,
        data: config?.setting_value || null,
      });
    } catch (error) {
      console.error("Error fetching bulk config:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to fetch bulk order configuration",
      });
    }
  };

  upsertBulkOrderConfig = async (req, res) => {
    try {
      // Fetch active admin bank details
      const bankDetails = await admin_bank_details.findOne({
        where: { is_active: true },
      });
      if (!bankDetails) {
        return res.status(400).json({
          success: false,
          error:
            "No active admin bank details found. Please add admin bank details first.",
        });
      }

      // Map DB fields to config schema fields
      const paymentAccount = {
        accountHolderName: bankDetails.account_holder_name,
        accountNumber: bankDetails.account_number,
        ifscCode: bankDetails.ifsc_code,
        bankName: bankDetails.bank_name,
        branchName: bankDetails.branch_name || "Main Branch", // fallback if not present
        upiId: bankDetails.upi_id || undefined,
        qrCode: bankDetails.qr_code || undefined,
      };

      // Merge paymentAccount into config
      const configBody = {
        ...req.body,
        paymentAccount,
      };
      console.log("configBody", configBody);

      const [config] = await PlatformSetting.upsert(
        {
          setting_key: "BULK_ORDER_CONFIG",
          setting_value: configBody,
          description: "Dynamic configuration for bulk order lifecycle",
        },
        { returning: true },
      );

      return res.status(200).json({
        success: true,
        message: "Bulk order configuration updated successfully",
        data: config?.setting_value || req.body,
      });
    } catch (error) {
      console.error("Error saving bulk config:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to update bulk order configuration",
      });
    }
  };

  CreateBulkOrderConfig = async (req, res) => {
    try {
      const existingConfig = await PlatformSetting.findOne({
        where: { setting_key: "BULK_ORDER_CONFIG" },
      });

      if (existingConfig) {
        return res.status(400).json({
          success: false,
          error:
            "Bulk order configuration already exists. Use update endpoint to modify.",
        });
      }

      // Fetch active admin bank details
      const bankDetails = await admin_bank_details.findOne({
        where: { is_active: true },
      });
      // if (!bankDetails) {
      //   return res.status(400).json({
      //     success: false,
      //     error:
      //       "No active admin bank details found. Please add admin bank details first.",
      //   });
      // }
      // // Map DB fields to config schema fields
      // const paymentAccount = {
      //   accountHolderName: bankDetails.account_holder_name,
      //   accountNumber: bankDetails.account_number,
      //   ifscCode: bankDetails.ifsc_code,
      //   bankName: bankDetails.bank_name,
      //   branchName: bankDetails.branch_name || "Main Branch", // fallback if not present
      //   upiId: bankDetails.upi_id || undefined,
      //   qrCode: bankDetails.qr_code || undefined,
      // };
      // Merge paymentAccount into config
      const configBody = {
        ...req.body,
        // paymentAccount,
      };
      const config = await PlatformSetting.create({
        setting_key: "BULK_ORDER_CONFIG",
        setting_value: configBody,
        description: "Dynamic configuration for bulk order lifecycle",
      });

      return res.status(200).json({
        success: true,
        message: "Bulk order configuration created successfully",
        data: config?.setting_value || req.body,
      });
    } catch (error) {
      console.error("Error creating bulk config:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to create bulk order configuration",
      });
    }
  };

  getPendingProducts = async (req, res) => {
    try {
      const result = await getPendingProducts(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching pending products:", error);
      res.status(500).json({ error: "Failed to fetch pending products" });
    }
  };

  getPendingStats = async (_req, res) => {
    try {
      const result = await getPendingStats();
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching pending stats:", error);
      res.status(500).json({ error: "Failed to fetch pending stats" });
    }
  };

  getProductById = async (req, res) => {
    try {
      const result = await getProductById(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching product by ID:", error);
      res.status(500).json({ error: "Failed to fetch product by ID" });
    }
  };

  approveProduct = async (req, res) => {
    try {
      const result = await approveProductFn(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error approving product:", error);
      res.status(500).json({ error: "Failed to approve product" });
    }
  };

  rejectProduct = async (req, res) => {
    try {
      const result = await rejectProductFn(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error rejecting product:", error);
      res.status(500).json({ error: "Failed to reject product" });
    }
  };

  modifiedProducts = async (req, res) => {
    try {
      const result = await modifiedProductsFn(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error modifying product:", error);
      res.status(500).json({ error: "Failed to modify product" });
    }
  };

  updateProduct = async (req, res) => {
    try {
      const result = await updateProductAdmin(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error updating product:", error);
      res.status(500).json({ error: "Failed to update product" });
    }
  };

  getAllSupplier = async (req, res) => {
    try {
      const result = await getAllSupplier(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching all suppliers:", error);
      res.status(500).json({ error: "Failed to fetch all suppliers" });
    }
  };

  blockSupplier = async (req, res) => {
    try {
      const { supplier_id } = req.params;
      const result = await blockSupplierByAdmin(supplier_id);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error blocking supplier:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to block supplier" });
    }
  };

  deleteSupplier = async (req, res) => {
    try {
      const { supplier_id } = req.params;
      const result = await deleteSupplierByAdmin(supplier_id);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error deleting supplier:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to delete supplier" });
    }
  };

  supplierKycVerification = async (req, res) => {
    try {
      const result = await supplierKycVerification(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching all suppliers:", error);
      res.status(500).json({ error: "Failed to fetch all suppliers" });
    }
  };

  verifySupplier = async (req, res) => {
    try {
      const result = await verifySupplier(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching all suppliers:", error);
      res.status(500).json({ error: "Failed to fetch all suppliers" });
    }
  };

  rejectSupplierProof = async (req, res) => {
    try {
      const result = await rejectSupplierProof(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching all suppliers:", error);
      res.status(500).json({ error: "Failed to fetch all suppliers" });
    }
  };

  getLiveProducts = async (req, res) => {
    try {
      const result = await getLiveProducts(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching live products:", error);
      res.status(500).json({ error: "Failed to fetch live products" });
    }
  };

  getLiveProductsStats = async (_req, res) => {
    try {
      const result = await getLiveProductsStats();
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching live products stats:", error);
      res.status(500).json({ error: "Failed to fetch live products stats" });
    }
  };

  updateLiveProductStatus = async (req, res) => {
    try {
      const result = await updateLiveProductStatusFn(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error updating live product status:", error);
      res.status(500).json({ error: "Failed to update product status" });
    }
  };

  archiveLiveProduct = async (req, res) => {
    try {
      const result = await archiveLiveProduct(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error archiving live product:", error);
      res.status(500).json({ error: "Failed to archive product" });
    }
  };

  getRejectedProducts = async (req, res) => {
    try {
      const result = await getRejectedProducts(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching rejected products:", error);
      res.status(500).json({ error: "Failed to fetch rejected products" });
    }
  };

  getRejectedStats = async (_req, res) => {
    try {
      const result = await getRejectedStats();
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching rejected stats:", error);
      res.status(500).json({ error: "Failed to fetch rejected stats" });
    }
  };

  deleteRejectedProduct = async (req, res) => {
    try {
      const result = await deleteOrResubmitRejectedProduct(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.status(200).json(result);
    } catch (error) {
      console.error("Error deleting/resubmitting rejected product:", error);
      res.status(500).json({ error: "Failed to delete rejected product" });
    }
  };

  verifyBulkOrderPayment = async (req, res) => {
    try {
      const { order_id } = req.params;
      const { transactionReference } = req.body;

      const bulkConfig = await PlatformSetting.findOne({
        where: { setting_key: "BULK_ORDER_CONFIG" },
      });
      const statusFlow = bulkConfig?.setting_value?.statusFlow || {};
      const pendingPaymentStatus =
        statusFlow.pendingPayment || "Pending Payment";
      const confirmedStatus = statusFlow.confirmed || "Confirmed";

      const order = await Order.findOne({
        where: {
          order_id,
          order_type: "BULK",
        },
      });

      if (!order) {
        return res.status(404).json({
          success: false,
          error: "Bulk order not found",
        });
      }

      if (
        order.payment_status === "VERIFIED" ||
        order.payment_verified_at ||
        order.payment_verified_by
      ) {
        return res.status(409).json({
          success: false,
          error: "Bulk order payment has already been verified",
        });
      }

      if (order.order_status !== pendingPaymentStatus) {
        return res.status(400).json({
          success: false,
          error: "Only bulk orders pending payment can be marked as confirmed",
        });
      }

      const payment = await Payment.findOne({
        where: {
          order_id,
          verification_status: "pending",
        },
        order: [["created_at", "DESC"]],
      });

      if (!payment) {
        return res.status(400).json({
          success: false,
          error: "No pending payment proof found for this order",
        });
      }

      if (transactionReference) {
        payment.transaction_ref = transactionReference;
        order.transaction_reference = transactionReference;
      }

      payment.verification_status = "verified";
      payment.payment_status = "success";
      payment.verified_at = new Date();
      payment.verified_by = req.user?.userId || null;

      order.order_status = confirmedStatus;
      order.payment_status = "VERIFIED";
      order.payment_verified_at = new Date();
      order.payment_verified_by = req.user?.userId || null;

      await payment.save();
      await order.save();

      return res.status(200).json({
        success: true,
        message: "Bulk order payment verified and order confirmed successfully",
        data: {
          orderId: order.order_id,
          orderStatus: order.order_status,
          paymentStatus: order.payment_status,
          transactionReference: order.transaction_reference,
          paymentVerifiedAt: order.payment_verified_at,
          paymentVerifiedBy: order.payment_verified_by,
          paymentProof: {
            paymentId: payment.payment_id,
            paymentMode: payment.payment_mode,
            screenshotUrl: payment.payment_screenshot_url,
            verificationStatus: payment.verification_status,
          },
        },
      });
    } catch (error) {
      console.error("Error verifying bulk order payment:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to verify bulk order payment",
      });
    }
  };

  rejectBulkOrderPayment = async (req, res) => {
    try {
      const { order_id } = req.params;
      const { reason } = req.body;

      const bulkConfig = await PlatformSetting.findOne({
        where: { setting_key: "BULK_ORDER_CONFIG" },
      });
      const statusFlow = bulkConfig?.setting_value?.statusFlow || {};
      const pendingPaymentStatus =
        statusFlow.pendingPayment || "Pending Payment";

      const order = await Order.findOne({
        where: {
          order_id,
          order_type: "BULK",
        },
      });

      if (!order) {
        return res.status(404).json({
          success: false,
          error: "Bulk order not found",
        });
      }

      if (
        order.payment_status === "VERIFIED" ||
        order.payment_verified_at ||
        order.payment_verified_by
      ) {
        return res.status(400).json({
          success: false,
          error: "Verified bulk order payments cannot be rejected",
        });
      }

      if (order.order_status !== pendingPaymentStatus) {
        return res.status(400).json({
          success: false,
          error: "Only bulk orders pending payment can be rejected",
        });
      }

      const payment = await Payment.findOne({
        where: {
          order_id,
          verification_status: "pending",
        },
        order: [["created_at", "DESC"]],
      });

      if (!payment) {
        return res.status(400).json({
          success: false,
          error: "No pending payment proof found for this order",
        });
      }

      payment.verification_status = "rejected";
      payment.payment_status = "failed";
      payment.rejected_at = new Date();
      payment.rejected_by = req.user?.userId || null;
      payment.rejection_reason = reason;

      order.payment_status = "REJECTED";
      order.order_status = pendingPaymentStatus;

      await payment.save();
      await order.save();

      return res.status(200).json({
        success: true,
        message: "Bulk order payment proof rejected successfully",
        data: {
          orderId: order.order_id,
          orderStatus: order.order_status,
          paymentStatus: order.payment_status,
          reason,
          rejectedAt: payment.rejected_at,
          rejectedBy: payment.rejected_by,
        },
      });
    } catch (error) {
      console.error("Error rejecting bulk order payment:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to reject bulk order payment",
      });
    }
  };

  // createAdmin Bank detail + updateAdmin Bank detail
  createAdminBankDetails = async (req, res) => {
    try {
      const result = await createAdminBankDetailsFn(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error creating admin bank details:", error);
      return res
        .status(500)
        .json({ error: "Failed to create admin bank details" });
    }
  };

  updateAdminBankDetails = async (req, res) => {
    try {
      const result = await updateAdminBankDetailsFn(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error updating admin bank details:", error);
      return res
        .status(500)
        .json({ error: "Failed to update admin bank details" });
    }
  };
  getSupplierPayoutStats = async (_req, res) => {
    try {
      const result = await getSupplierPayoutStats();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching supplier payout stats:", error);
      res.status(500).json({ error: "Failed to fetch payout stats" });
    }
  };

  getSupplierPayoutList = async (_req, res) => {
    try {
      const result = await getSupplierPayoutList();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching supplier payout list:", error);
      res.status(500).json({ error: "Failed to fetch payout list" });
    }
  };

  getPartnerPayoutStats = async (_req, res) => {
    try {
      const result = await getPartnerPayoutStats();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching partner payout stats:", error);
      res.status(500).json({ error: "Failed to fetch payout stats" });
    }
  };

  getPartnerPayoutList = async (_req, res) => {
    try {
      const result = await getPartnerPayoutList();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching partner payout list:", error);
      res.status(500).json({ error: "Failed to fetch payout list" });
    }
  };

  getSettlementStats = async (_req, res) => {
    try {
      const result = await getSettlementStats();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching settlement stats:", error);
      res.status(500).json({ error: "Failed to fetch settlement stats" });
    }
  };

  getSettlementList = async (req, res) => {
    try {
      const result = await getSettlementList(req);
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching settlement list:", error);
      res.status(500).json({ error: "Failed to fetch settlement list" });
    }
  };

  getTransactionStats = async (_req, res) => {
    try {
      const result = await getTransactionStats();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching transaction stats:", error);
      res.status(500).json({ error: "Failed to fetch transaction stats" });
    }
  };

  getTransactionList = async (req, res) => {
    try {
      const result = await getTransactionList(req);
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching transaction list:", error);
      res.status(500).json({ error: "Failed to fetch transaction list" });
    }
  };

  getWalletStats = async (_req, res) => {
    try {
      const result = await getWalletStats();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching wallet stats:", error);
      res.status(500).json({ error: "Failed to fetch wallet stats" });
    }
  };

  getWalletList = async (_req, res) => {
    try {
      const result = await getWalletList();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching wallet list:", error);
      res.status(500).json({ error: "Failed to fetch wallet list" });
    }
  };

  getPlatformCollectionAccount = async (_req, res) => {
    try {
      const result = await getPlatformCollectionAccount();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching platform collection account:", error);
      res.status(500).json({
        success: false,
        message: "Failed to fetch platform payment details",
      });
    }
  };

  updatePlatformCollectionAccount = async (req, res) => {
    try {
      const result = await upsertPlatformCollectionAccount(req.body);
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error updating platform collection account:", error);
      res.status(500).json({
        success: false,
        message: "Failed to update platform payment details",
      });
    }
  };

  uploadPlatformCollectionQr = async (req, res) => {
    try {
      const result = await setPlatformCollectionQrFromUpload(req);
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error uploading platform QR:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to upload QR image" });
    }
  };

  deletePlatformCollectionQr = async (_req, res) => {
    try {
      const result = await clearPlatformCollectionQr();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error clearing platform QR:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to remove QR image" });
    }
  };

  deletePlatformCollectionAccount = async (_req, res) => {
    try {
      const result = await destroyPlatformCollectionAccount();
      if (!result.success) return res.status(400).json(result);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error deleting platform collection account:", error);
      res.status(500).json({
        success: false,
        message: "Failed to delete platform payment details",
      });
    }
  };

  reviewBilti = async (req, res) => {
    try {
      const { biltiId } = req.params;
      const { status, reason } = req.body;

      if (!biltiId) {
        return res.status(400).json({
          success: false,
          error: "Bilti ID is required",
        });
      }

      if (!["verified", "rejected"].includes(status)) {
        return res.status(400).json({
          success: false,
          error: "Status must be either verified or rejected",
        });
      }

      if (status === "rejected" && !reason) {
        return res.status(400).json({
          success: false,
          error: "Reason is required when rejecting bilti",
        });
      }

      const bilti = await SupplierBilti.findOne({
        where: { biltiId },
      });

      if (!bilti) {
        return res.status(404).json({
          success: false,
          error: "Bilti not found",
        });
      }

      if (bilti.status !== "pending") {
        return res.status(409).json({
          success: false,
          error: "Only pending bilti can be reviewed",
        });
      }

      bilti.status = status;
      bilti.reason = status === "rejected" ? reason : null;
      await bilti.save();

      const biltiImages = bilti.bilti_image_url
        ? (() => {
            try {
              const parsed = JSON.parse(bilti.bilti_image_url);
              return Array.isArray(parsed) ? parsed : [parsed];
            } catch {
              return [bilti.bilti_image_url];
            }
          })()
        : [];

      return res.status(200).json({
        success: true,
        message: `Bilti ${status} successfully`,
        data: {
          ...bilti.toJSON(),
          bilti_images: biltiImages,
        },
      });
    } catch (error) {
      console.error("Error reviewing bilti:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to review bilti",
      });
    }
  };

  getBiltiUploads = async (req, res) => {
    try {
      const biltiOrders = await SupplierBilti.findAll({});

      if (!biltiOrders || biltiOrders.length === 0) {
        return res.status(404).json({
          success: false,
          error: "No Bilti uploads found",
        });
      }

      const formattedBiltiOrders = biltiOrders.map((bilti) => {
        const biltiImages = bilti.bilti_image_url
          ? (() => {
              try {
                const parsed = JSON.parse(bilti.bilti_image_url);
                return Array.isArray(parsed) ? parsed : [parsed];
              } catch {
                return [bilti.bilti_image_url];
              }
            })()
          : [];

        return {
          ...bilti.toJSON(),
          bilti_images: biltiImages,
        };
      });

      return res.status(200).json({
        success: true,
        message: `Supplier Bilti uploads fetched successfully`,
        data: formattedBiltiOrders,
      });
    } catch (error) {
      console.error("Error Supplier Bilti uploads fetching:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to fetch bilti",
      });
    }
  };

  getSupportTickets = async (req, res) => {
    try {
      const result = await getAdminSupportTickets(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching support tickets:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch support tickets",
      });
    }
  };

  getSupportTicketById = async (req, res) => {
    try {
      const result = await getAdminSupportTicketById(req);
      if (!result.success) {
        const statusCode =
          String(result.error || "").toLowerCase().includes("not found")
            ? 404
            : 400;
        return res.status(statusCode).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching support ticket by id:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch support ticket",
      });
    }
  };

  updateSupportTicket = async (req, res) => {
    try {
      const result = await updateAdminSupportTicket(req);
      if (!result.success) {
        const statusCode =
          String(result.error || "").toLowerCase().includes("not found")
            ? 404
            : 400;
        return res.status(statusCode).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error updating support ticket:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to update support ticket",
      });
    }
  };

  getAllDropshipperKycVerifications = async (req, res) => {
    try {
      const result = await getAllDropshipperKycVerifications(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching dropshipper KYC verifications:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch dropshipper KYC verifications",
      });
    }
  };

  verifyDropshipperKyc = async (req, res) => {
    try {
      const result = await verifyDropshipperKyc(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error verifying dropshipper KYC:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to verify dropshipper KYC",
      });
    }
  };

  rejectDropshipperKyc = async (req, res) => {
    try {
      const result = await rejectDropshipperKyc(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error rejecting dropshipper KYC:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to reject dropshipper KYC",
      });
    }
  };

  getAllResellers = async (req, res) => {
    try {
      const result = await getAllResellers(req);
      res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching all resellers:", error);
      res.status(500).json({ error: "Failed to fetch all resellers" });
    }
  };

  updateResellerStatus = async (req, res) => {
    try {
      const result = await updateResellerStatusFn(
        req.params.reseller_id,
        req.body.status,
      );
      if (!result?.success) {
        const message = String(result?.message || result?.error || "");
        const statusCode =
          message.toLowerCase().includes("not found") ? 404 : 400;
        return res.status(statusCode).json(result);
      }
      return res.status(200).json(result);
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: err.message || "Failed to update reseller status",
      });
    }
  };

  getAdminOrderManagement = async (req, res) => {
    try {
      const result = await getAdminOrderManagementFn(req);
      if (!result?.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching admin order management data:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch admin order management data",
      });
    }
  };

  reassignAdminOrderSupplier = async (req, res) => {
    try {
      const result = await reassignAdminOrderSupplierFn(req);
      if (!result?.success) {
        const statusCode = Number(result?.statusCode) || 400;
        return res.status(statusCode).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error reassigning admin order supplier:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to reassign admin order supplier",
      });
    }
  };

  cancelAdminOrderFromShopify = async (req, res) => {
    try {
      const result = await cancelAdminOrderFromShopifyFn(req);
      if (!result?.success) {
        const statusCode = Number(result?.statusCode) || 400;
        return res.status(statusCode).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error cancelling admin Shopify order:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to cancel Shopify order",
      });
    }
  };

  getAdminShopifyStores = async (req, res) => {
    try {
      const result = await getAdminShopifyStoresFn(req);
      if (!result?.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching admin Shopify stores:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch Shopify stores",
      });
    }
  };

  getAdminShopifyStoreDetail = async (req, res) => {
    try {
      const result = await getAdminShopifyStoreDetailFn(req);
      if (!result?.success) {
        const message = String(result?.message || result?.error || "");
        const statusCode =
          message.toLowerCase().includes("not found") ? 404 : 400;
        return res.status(statusCode).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching admin Shopify store detail:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch Shopify store details",
      });
    }
  };

  updateAdminShopifyStoreStatus = async (req, res) => {
    try {
      const storeId = req.params?.store_id;
      const raw = req.body?.is_active;
      const reason = String(req.body?.reason ?? "").trim();
      const normalized =
        typeof raw === "boolean"
          ? raw
          : typeof raw === "string"
            ? raw.toLowerCase() === "true"
              ? true
              : raw.toLowerCase() === "false"
                ? false
                : null
            : null;

      if (normalized === null) {
        return res.status(400).json({
          success: false,
          message: "is_active must be true or false",
        });
      }
      if (!normalized && !reason) {
        return res.status(400).json({
          success: false,
          message: "reason is required when disabling Shopify store",
        });
      }

      const result = await updateAdminShopifyStoreStatusFn(
        storeId,
        normalized,
        reason,
        {
          adminUserId: req.user?.userId || req.user?.id || null,
          adminName: req.user?.name || null,
        },
      );
      if (!result?.success) {
        const message = String(result?.message || result?.error || "");
        const statusCode =
          message.toLowerCase().includes("not found") ? 404 : 400;
        return res.status(statusCode).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error updating admin Shopify store status:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to update Shopify store status",
      });
    }
  };

  validateHeaders = (headers) => {
    const missing = this.FIELD_MAP.filter((f) => f.required)
      .map((f) => f.csv)
      .filter((h) => !headers.includes(h));

    return missing;
  };

  validateRow = (row, headers) => {
    const errors = [];

    for (const field of this.FIELD_MAP) {
      const raw = (row[field.csv] ?? "").toString().trim();
      const isEmpty = raw === "" || raw.toLowerCase() === "nan";

      // Required check
      if (field.required && isEmpty) {
        errors.push(`${field.csv} is required`);
        continue;
      }

      if (isEmpty) continue;

      // Integer validation
      if (field.type === "integer" && !Number.isInteger(Number(raw))) {
        errors.push(`${field.csv} must be a valid integer`);
      }

      // Decimal validation
      if (field.type === "decimal" && !/^-?\d+(\.\d+)?$/.test(raw)) {
        errors.push(`${field.csv} must be a valid decimal`);
      }

      // Enum validation (case-insensitive)
      if (field.type === "enum") {
        const allowed = field.values.map((v) => v.toLowerCase());
        if (!allowed.includes(raw.toLowerCase())) {
          errors.push(
            `${field.csv} must be one of: ${field.values.join(", ")}`,
          );
        }
      }
    }

    return errors;
  };

  coerceRow = (row) => {
    const data = {};

    for (const field of this.FIELD_MAP) {
      const raw = (row[field.csv] ?? "").toString().trim();

      if (!raw) {
        data[field.key] = null;
        continue;
      }

      if (field.type === "integer") {
        data[field.key] = parseInt(raw, 10);
      } else if (field.type === "decimal") {
        data[field.key] = parseFloat(raw);
      } else if (field.type === "enum") {
        // normalize enum casing
        const match = field.values.find(
          (v) => v.toLowerCase() === raw.toLowerCase(),
        );
        data[field.key] = match || raw;
      } else {
        data[field.key] = raw;
      }
    }

    return data;
  };

  buildDownloadLink = (req, historyId) =>
    `${req.protocol}://${req.get("host")}${req.baseUrl}/resellers/uploads/${historyId}/download`;

  writeCsvSnapshot = (prefix, originalName, csvContent) => {
    const safeOriginalName = originalName.replace(/\s+/g, "_");
    const fileName = `${prefix}_${Date.now()}_${safeOriginalName}`;
    const filePath = path.join(UPLOAD_DIR, fileName);
    fs.writeFileSync(filePath, csvContent, "utf8");
    return fileName;
  };

  uploadCsv = async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }

      const csvString = req.file?.buffer?.toString("utf8");
      const lines = csvString.split("\n");

      // Find real header row dynamically
      const headerLineIndex = lines.findIndex((line) =>
        line.includes("*External Order Id"),
      );

      if (headerLineIndex === -1) {
        return res.status(400).json({
          message: "Could not find header row containing '*External Order Id'",
        });
      }

      const cleanedCsv = lines.slice(headerLineIndex).join("\n");

      const rows = parse(cleanedCsv, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_quotes: true,
      });

      // Filter out blank trailing rows (rows where all values are empty)
      const nonEmptyRows = rows.filter((row) =>
        Object.values(row).some(
          (val) =>
            val !== null && val !== undefined && val.toString().trim() !== "",
        ),
      );

      if (!nonEmptyRows.length) {
        return res.status(400).json({
          message: "CSV file is empty or has no data rows",
        });
      }

      const headers = Object.keys(nonEmptyRows[0]);

      // Validate headers
      const missingHeaders = this.validateHeaders(headers);
      if (missingHeaders.length) {
        return res.status(400).json({
          message: `Missing required columns: ${missingHeaders.join(", ")}`,
        });
      }

      // ✅ Get supplierId early so it's available in ALL branches below
      const supplierId = req.body.supplier_id ?? null;
      if (!supplierId) {
        return res.status(400).json({
          success: false,
          message: "supplier_id is required in the request body",
        });
      }

      let hasError = false;
      const rowsWithErrors = [];

      nonEmptyRows.forEach((row, i) => {
        const errors = this.validateRow(row, headers);
        if (errors.length) hasError = true;
        rowsWithErrors.push({
          ...row,
          Error: errors.length ? `[Row ${i + 2}] ${errors.join(" | ")}` : "",
          row: i + 2,
        });
      });

      // ✅ VALIDATION ERROR branch — with supplier_id
      if (hasError) {
        const errorCsv = stringify(rowsWithErrors, { header: true });
        const errorCount = rowsWithErrors.filter((r) => r.Error).length;
        const errorFileName = this.writeCsvSnapshot(
          "error",
          req.file.originalname,
          errorCsv,
        );

        const errorRecord = await CsvUploadError.create({
          file_name: req.file.originalname,
          total_rows: nonEmptyRows.length,
          error_count: errorCount,
          rows_with_errors: rowsWithErrors,
          error_csv_content: errorCsv,
        });

        // ✅ ONLY validation error history here
        const historyRecord = await BulkUploadHistory.create({
          supplier_id: supplierId,
          file_name: req.file.originalname,
          status: "FAILED",
          total_rows: nonEmptyRows.length,
          success_count: nonEmptyRows.length - errorCount,
          error_count: errorCount,
          csv_content: errorFileName,
          error_message: "CSV has validation errors",
          data: { errorRecordId: errorRecord.id, type: "VALIDATION_ERROR" },
        });

        return res.status(422).json({
          success: false,
          message: "CSV has validation errors",
          historyId: historyRecord.id,
          errorId: errorRecord.id,
          errorCount: errorCount,
          successCount: nonEmptyRows.length - errorCount,
          downloadLink: this.buildDownloadLink(req, historyRecord.id),
        });
      }

      // =========================
      // BULK INSERT (chunked)
      // =========================
      try {
        const records = nonEmptyRows.map((row) => ({
          ...this.coerceRow(row),
          supplier_id: supplierId,
        }));

        console.log("📋 Total records to insert:", records.length);
        console.log(
          "🔍 Sample record (first):",
          JSON.stringify(records[0], null, 2),
        );

        // Duplicate check within CSV
        const orderIds = records.map((r) => r.external_order_id);
        const duplicates = orderIds.filter(
          (id, i) => orderIds.indexOf(id) !== i,
        );
        if (duplicates.length) {
          return res.status(422).json({
            message: `Duplicate Order IDs in CSV: ${[...new Set(duplicates)].join(", ")}`,
          });
        }

        // Check against existing DB records
        const existing = await BulkOrderUpload.findAll({
          where: { external_order_id: orderIds },
          attributes: ["external_order_id"],
        });
        if (existing.length) {
          const existingIds = existing.map((r) => r.external_order_id);
          return res.status(422).json({
            message: `Order IDs already exist in DB: ${existingIds.join(", ")}`,
          });
        }

        const transaction = await sequelize.transaction();
        try {
          const chunkSize = 1000;
          for (let i = 0; i < records.length; i += chunkSize) {
            const chunk = records.slice(i, i + chunkSize);
            console.log(
              `📦 Inserting chunk ${i / chunkSize + 1} with ${chunk.length} records...`,
            );
            await BulkOrderUpload.bulkCreate(chunk, {
              transaction,
              validate: true,
              individualHooks: false,
            });
          }
          await transaction.commit();
          console.log("✅ All chunks committed successfully");

          const successCsv = stringify(records, {
            header: true,
            columns: Object.keys(records[0]),
          });

          const safeFileName = this.writeCsvSnapshot(
            "success",
            req.file.originalname,
            successCsv,
          );

          // ✅ SUCCESS branch — with supplier_id
          const historyRecord = await BulkUploadHistory.create({
            supplier_id: supplierId,
            file_name: req.file.originalname,
            status: "SUCCESS",
            total_rows: records.length,
            success_count: records.length,
            error_count: 0,
            csv_content: safeFileName,
            data: {},
          });

          return res.json({
            success: true,
            message: "All records inserted successfully",
            inserted: records.length,
            historyId: historyRecord.id,
            downloadLink: this.buildDownloadLink(req, historyRecord.id),
          });
        } catch (transactionErr) {
          try {
            await transaction.rollback();
          } catch (rollbackErr) {
            console.error(
              "Failed to rollback transaction:",
              rollbackErr.message,
            );
          }

          const dbError =
            transactionErr.parent?.message || transactionErr.message;
          const dbCode = transactionErr.parent?.code;
          const dbDetail = transactionErr.parent?.detail;

          console.error("❌ INSERT Transaction Failed:", dbError);
          throw transactionErr;
        }
      } catch (err) {
        console.error("❌ Outer catch - Error:", err.message);

        const dbError = err.parent?.message || err.message;
        const dbCode = err.parent?.code;
        const dbDetail = err.parent?.detail;

        try {
          const errorCsv = stringify(nonEmptyRows, { header: true });
          const errorFileName = this.writeCsvSnapshot(
            "error",
            req.file.originalname,
            errorCsv,
          );

          // ✅ DB INSERT ERROR branch — with supplier_id
          const historyRecord = await BulkUploadHistory.create({
            supplier_id: supplierId,
            file_name: req.file.originalname,
            status: "FAILED",
            total_rows: nonEmptyRows.length,
            success_count: 0,
            error_count: nonEmptyRows.length,
            csv_content: errorFileName,
            error_message: dbError || "Bulk insert failed",
            data: {},
          });

          return res.status(500).json({
            success: false,
            historyId: historyRecord.id,
            error: dbError,
            errorCode: dbCode || "UNKNOWN_ERROR",
            details: dbDetail || null,
            downloadLink: this.buildDownloadLink(req, historyRecord.id),
            hint: "Check that all required fields are populated and data types match expected values",
          });
        } catch (historyErr) {
          console.error("Failed to save error to history:", historyErr.message);
        }

        return res.status(500).json({
          success: false,
          error: dbError,
          errorCode: dbCode || "UNKNOWN_ERROR",
          details: dbDetail || null,
          hint: "Check that all required fields are populated and data types match expected values",
        });
      }
    } catch (err) {
      console.error(err);
      return res.status(500).json({
        success: false,
        error: err.message,
      });
    }
  };

  getErrorHistory = async (req, res) => {
    try {
      const { page = 1, limit = 20, status = null, search = "" } = req.query;
      const safePage = Math.max(Number(page) || 1, 1);
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const offset = (safePage - 1) * safeLimit;

      // const { Op } = require("sequelize");
      const where = {};
      if (status && ["SUCCESS", "FAILED"].includes(status)) {
        where.status = status;
      }
      if (search) {
        where.file_name = { [Op.iLike]: `%${search}%` };
      }

      const count = Number(await BulkUploadHistory.count({ where })) || 0;
      const rows = await BulkUploadHistory.findAll({
        where,
        order: [["uploaded_at", "DESC"]],
        limit: safeLimit,
        offset,
      });

      res.json({
        success: true,
        data: rows,
        pagination: {
          total: count,
          page: safePage,
          limit: safeLimit,
          pages: Math.ceil(count / safeLimit),
        },
      });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err.message,
      });
    }
  };

  getUploadDetail = async (req, res) => {
    try {
      const { id } = req.params;
      const record = await BulkUploadHistory.findByPk(id);

      if (!record) {
        return res.status(404).json({
          success: false,
          message: "Upload record not found",
        });
      }

      res.json({
        success: true,
        data: {
          id: record.id,
          fileName: record.file_name,
          status: record.status,
          uploadedAt: record.uploaded_at,
          totalRows: record.total_rows,
          successCount: record.success_count,
          errorCount: record.error_count,
          errorMessage: record.error_message,
          successPercentage: record.total_rows
            ? Math.round((record.success_count / record.total_rows) * 100)
            : 0,
          downloadLink: `${req.protocol}://${req.get("host")}${req.baseUrl}/resellers/uploads/${id}/download`,
        },
      });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err.message,
      });
    }
  };

  getUploadErrorPreview = async (req, res) => {
    try {
      const { id } = req.params;
      const { limit = 10 } = req.query;
      const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 100);

      const errorRecord = await CsvUploadError.findByPk(id);

      if (!errorRecord) {
        return res.status(404).json({
          success: false,
          message: "Error record not found",
        });
      }

      const rowsWithErrors = errorRecord.rows_with_errors || [];
      const errorRows = rowsWithErrors.filter((r) => r.Error);

      res.json({
        success: true,
        data: {
          id: errorRecord.id,
          fileName: errorRecord.file_name,
          totalRows: errorRecord.total_rows,
          errorCount: errorRecord.error_count,
          uploadedAt: errorRecord.uploaded_at,
          errors: errorRows.slice(0, safeLimit),
          totalErrors: errorRows.length,
          showing: Math.min(safeLimit, errorRows.length),
          downloadLink: `${req.protocol}://${req.get("host")}${req.baseUrl}/resellers/errors/${id}/download`,
        },
      });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err.message,
      });
    }
  };

  downloadErrorCsv = async (req, res) => {
    try {
      const record = await CsvUploadError.findByPk(req.params.id);

      if (!record) {
        return res.status(404).json({
          success: false,
          message: "Upload record not found",
        });
      }

      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename=errors_${record.file_name}_${record.id}.csv`,
      );

      res.send(record.error_csv_content);
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err.message,
      });
    }
  };

  getDashboardStats = async (_req, res) => {
    try {
      const result = await getDashboardStatsFn();
      if (!result.success) {
        return res.status(500).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      console.error("Error fetching dashboard stats:", error);
      return res.status(500).json({ success: false, error: "Failed to fetch dashboard stats" });
    }
  };

  downloadUploadCsv = async (req, res) => {
    try {
      const { id } = req.params;
      const record = await BulkUploadHistory.findByPk(id);

      if (!record) {
        return res
          .status(404)
          .json({ success: false, message: "Record not found" });
      }

      const storedValue = record.csv_content;
      const filePath = path.resolve("uploads/bulk-orders", storedValue || "");

      if (storedValue && fs.existsSync(filePath)) {
        res.setHeader("Content-Type", "text/csv");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${path.basename(storedValue)}"`,
        );

        return res.sendFile(filePath);
      }

      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${record.status.toLowerCase()}_${record.file_name}"`,
      );
      return res.send(storedValue || "");
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  downloadBulkOrderTemplate = async (req, res) => {
    try {
      const headers = this.FIELD_MAP.map((f) => f.csv);
      const csvContent = stringify([], { header: true, columns: headers });
      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="bulk_order_template.csv"',
      );
      return res.send(csvContent);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  // ─── Settlement & Payment Endpoints ───────────────────────────────────────

  /** POST /payouts/settlements — create a settlement for entity */
  createSettlement = async (req, res) => {
    try {
      const { entityType, entityId } = req.body;
      if (!entityType || !entityId) {
        return res.status(400).json({
          success: false,
          error: "entityType and entityId are required",
        });
      }
      const settlement = await createSettlement(entityType, entityId);
      if (!settlement) {
        return res.status(400).json({
          success: false,
          error: "Nothing to settle or below minimum balance",
        });
      }
      res.status(201).json({ success: true, settlement });
    } catch (error) {
      console.error("Error creating settlement:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to create settlement" });
    }
  };

  /** PATCH /payouts/settlements/:id/process — process/complete a settlement */
  processSettlement = async (req, res) => {
    try {
      const { id } = req.params;
      const { bankReference } = req.body;

      if (!bankReference || !bankReference.trim()) {
        return res.status(400).json({
          success: false,
          error: "Bank reference / UTR number is required",
        });
      }

      // Payment proof URL from uploaded file (if any)
      const paymentProof = req.file
        ? req.file.location || `/uploads/${req.file.filename}`
        : req.body.paymentProof || null;

      const settlement = await processSettlement(
        id,
        bankReference.trim(),
        paymentProof,
      );
      if (!settlement) {
        return res.status(404).json({
          success: false,
          error: "Settlement not found or not in pending state",
        });
      }
      res.status(200).json({ success: true, settlement });
    } catch (error) {
      console.error("Error processing settlement:", error);
      res
        .status(500)
        .json({ success: false, message: error.message || "Failed to process settlement" });
    }
  };

  /** POST /payouts/cod-remit — mark COD orders as remitted */
  markCodRemitted = async (req, res) => {
    try {
      const { orderIds } = req.body;
      if (!Array.isArray(orderIds) || orderIds.length === 0) {
        return res
          .status(400)
          .json({ success: false, error: "orderIds array is required" });
      }
      const count = await markCodRemitted(orderIds);
      res.status(200).json({ success: true, updatedCount: count });
    } catch (error) {
      console.error("Error marking COD remitted:", error);
      res.status(500).json({
        success: false,
        message: "Failed to mark COD orders as remitted",
      });
    }
  };

  /** GET /payouts/wallet/:entityType/:entityId — get wallet balance for entity */
  getEntityWalletBalance = async (req, res) => {
    try {
      const { entityType, entityId } = req.params;
      const result = await getWalletBalance(entityType, entityId);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      console.error("Error fetching wallet balance:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to fetch wallet balance" });
    }
  };

  /** GET /payment-config — get payment configuration */
  getPaymentConfig = async (_req, res) => {
    try {
      const config = await getPlatformFeeConfig();
      res.status(200).json({ success: true, config });
    } catch (error) {
      console.error("Error fetching payment config:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to fetch payment config" });
    }
  };

  /** PUT /payment-config — update payment configuration */
  updatePaymentConfig = async (req, res) => {
    try {
      const {
        platformFeePct,
        fixedPlatformFee,
        rtoDrpCharge,
        payoutCycleDays,
        minDropshipperBalance,
      } = req.body;
      const [setting] = await PlatformSetting.upsert({
        setting_key: "PAYMENT_CONFIG",
        setting_value: {
          platformFeePct: platformFeePct ?? 5,
          fixedPlatformFee: fixedPlatformFee ?? null,
          rtoDrpCharge: rtoDrpCharge ?? 75,
          payoutCycleDays: payoutCycleDays ?? 3,
          minDropshipperBalance: minDropshipperBalance ?? 500,
        },
        description: "Payment flow configuration",
      });
      res.status(200).json({ success: true, setting });
    } catch (error) {
      console.error("Error updating payment config:", error);
      res
        .status(500)
        .json({ success: false, message: "Failed to update payment config" });
    }
  };

  // getBulkOrderUploads = async (req, res) => {
  //   try {
  //     const { page = 1, limit = 20 } = req.query;
  //     const { supplier_id } = req.params;

  //     if (!supplier_id) {
  //       return res.status(400).json({
  //         success: false,
  //         error: "supplier_id is required",
  //       });
  //     }

  //     const safePage = Math.max(Number(page) || 1, 1);
  //     const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  //     const offset = (safePage - 1) * safeLimit;

  //     const { count, rows } = await BulkOrderUpload.findAndCountAll({
  //       where: { supplier_id },
  //       order: [["createdAt", "DESC"]],
  //       limit: safeLimit,
  //       offset,
  //     });

  //     return res.status(200).json({
  //       success: true,
  //       data: {
  //         total: count,
  //         page: safePage,
  //         limit: safeLimit,
  //         totalPages: Math.ceil(count / safeLimit),
  //         records: rows,
  //       },
  //     });
  //   } catch (error) {
  //     console.error("Error fetching bulk order uploads:", error);
  //     return res.status(500).json({
  //       success: false,
  //       error: "Failed to fetch bulk order uploads",
  //     });
  //   }
  // };

  deleteAllBulkOrderUploads = async (req, res) => {
    try {
      const { supplier_id } = req.params;

      if (!supplier_id) {
        return res.status(400).json({
          success: false,
          error: "supplier_id is required",
        });
      }

      const count = await BulkOrderUpload.destroy({
        where: { supplier_id },
      });

      if (count === 0) {
        return res.status(404).json({
          success: false,
          error: "No records found for this supplier",
        });
      }

      return res.status(200).json({
        success: true,
        message: `${count} bulk order upload(s) deleted successfully`,
        deletedCount: count,
      });
    } catch (error) {
      console.error("Error deleting all bulk order uploads:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to delete bulk order uploads",
      });
    }
  };

  getSupplierUploadHistory = async (req, res) => {
    try {
      const { supplier_id } = req.params;
      const { page = 1, limit = 20, status } = req.query;

      if (!supplier_id) {
        return res.status(400).json({
          success: false,
          error: "supplier_id is required",
        });
      }

      const safePage = Math.max(Number(page) || 1, 1);
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const offset = (safePage - 1) * safeLimit;

      const where = { supplier_id }; // ✅ now a direct column query

      if (status && ["SUCCESS", "FAILED"].includes(status.toUpperCase())) {
        where.status = status.toUpperCase();
      }

      const count = Number(await BulkUploadHistory.count({ where })) || 0;
      const rows = await BulkUploadHistory.findAll({
        where,
        order: [["uploaded_at", "DESC"]],
        limit: safeLimit,
        offset,
      });

      const baseUrl = `${req.protocol}://${req.get("host")}${req.baseUrl}`;

      const records = rows.map((record) => {
        const isSuccess = record.status === "SUCCESS";
        const errorRecordId = record.data?.errorRecordId || null;

        return {
          id: record.id,
          supplierId: record.supplier_id,
          fileName: record.file_name,
          status: record.status,
          uploadedAt: record.uploaded_at,
          totalRows: record.total_rows,
          successCount: record.success_count,
          errorCount: record.error_count,
          errorMessage: record.error_message || null,
          successPercentage: record.total_rows
            ? Math.round((record.success_count / record.total_rows) * 100)
            : 0,
          successFileLink: isSuccess
            ? `${baseUrl}/resellers/uploads/${record.id}/download`
            : null,
          errorFileLink:
            !isSuccess && errorRecordId
              ? `${baseUrl}/resellers/errors/${errorRecordId}/download`
              : !isSuccess
                ? `${baseUrl}/resellers/uploads/${record.id}/download`
                : null,
        };
      });

      return res.status(200).json({
        success: true,
        data: {
          supplier_id,
          total: count,
          page: safePage,
          limit: safeLimit,
          totalPages: Math.ceil(count / safeLimit),
          records,
        },
      });
    } catch (error) {
      console.error("Error fetching supplier upload history:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to fetch supplier upload history",
      });
    }
  };
}

export default new SuperAdminController();
