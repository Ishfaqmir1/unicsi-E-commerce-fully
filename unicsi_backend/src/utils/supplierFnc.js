import {
  Supplier,
  ProductImage,
  Product,
  ProductVariant,
  Warehouse,
  Inventory,
  supplier_bank_details,
  supplier_gst_details,
  ProductOption,
  ProductOptionValue,
  Category,
  PlatformSetting,
  DropshipperSourceRequest,
  SupplierBilti,
  Order,
  Payment,
  ShopifyOrder,
  ProductVideo,
  LedgerEntry,
  ShopifyOrderItem,
  BulkOrderUpload,
  User,
  SupplierKyc,
  SupportTicket,
} from "../models/index.js";
import { getPlatformFeeConfig } from "../services/paymentService.js";
import { applyLateDispatchPenaltyIfEligible } from "../services/penaltyService.js";
import { Op } from "sequelize";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import sequelize from "../config/database.js";
import { publicFileUrl } from "./publicFileUrl.js";
import { createVelocityWarehouse } from "../services/velocityLogistics.js";
import { generateSku, generateSkuBatch } from "./skuGenerator.js";

const MILLISECONDS_IN_A_DAY = 24 * 60 * 60 * 1000;
const catch_error_msg = "Something went wrong!";
let sourceRequestExpectedDailyOrdersColumn = undefined;
let productSourceRequestColumnExists = undefined;
let supportTicketsTableExists = undefined;
const SOURCE_REQUEST_TOKEN_REGEX = /\[source_request_id:([0-9a-fA-F-]{36})\]/i;
const SOURCE_REQUEST_TEXT_REGEX = /source\s*request\s*id\s*:\s*([0-9a-fA-F-]{36})/i;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SUPPORTED_PRODUCT_IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
]);
const SUPPORTED_PRODUCT_VIDEO_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".webm",
  ".mkv",
]);

const SUPPORT_ISSUE_TYPES = new Set([
  "Order Issue",
  "Payment Issue",
  "Shipping Issue",
  "Product Issue",
  "Account Issue",
  "Return / Refund",
  "Other",
]);
const SUPPORT_PRIORITY = new Set(["LOW", "MEDIUM", "HIGH"]);
const SUPPORT_STATUS = new Set(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]);

const getFileExtension = (fileName = "") => {
  const normalized = String(fileName || "").trim().toLowerCase();
  const dotIndex = normalized.lastIndexOf(".");
  return dotIndex >= 0 ? normalized.slice(dotIndex) : "";
};

const isValidEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());

const toPlainText = (value) =>
  String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const normalizeSourceRequestId = (value) => {
  const normalized = String(value || "").trim();
  return normalized || null;
};

const extractSourceRequestIdFromText = (value) => {
  const text = String(value || "");
  if (!text) return null;

  const tokenMatch = text.match(SOURCE_REQUEST_TOKEN_REGEX);
  if (tokenMatch?.[1]) {
    return normalizeSourceRequestId(tokenMatch[1]);
  }

  const textMatch = text.match(SOURCE_REQUEST_TEXT_REGEX);
  if (textMatch?.[1]) {
    return normalizeSourceRequestId(textMatch[1]);
  }

  return null;
};

const attachSourceRequestMarker = (description, sourceRequestId) => {
  const normalizedSourceRequestId = normalizeSourceRequestId(sourceRequestId);
  if (!normalizedSourceRequestId) {
    return description;
  }

  if (extractSourceRequestIdFromText(description)) {
    return description;
  }

  const base = String(description || "").trim();
  return base
    ? `${base}\n[source_request_id:${normalizedSourceRequestId}]`
    : `[source_request_id:${normalizedSourceRequestId}]`;
};

const hasProductSourceRequestColumn = async () => {
  if (productSourceRequestColumnExists !== undefined) {
    return productSourceRequestColumnExists;
  }

  try {
    const tableName = Product.getTableName();
    const table = typeof tableName === "string" ? tableName : tableName.tableName;
    const definition = await sequelize.getQueryInterface().describeTable(table);
    productSourceRequestColumnExists = Boolean(definition?.source_request_id);
  } catch {
    productSourceRequestColumnExists = false;
  }

  return productSourceRequestColumnExists;
};

const hasSupportTicketsTable = async () => {
  // Cache positive result. If migration has not run yet, keep checking until it exists.
  if (supportTicketsTableExists === true) {
    return true;
  }

  try {
    const tableName = SupportTicket.getTableName();
    const table = typeof tableName === "string" ? tableName : tableName.tableName;
    await sequelize.getQueryInterface().describeTable(table);
    supportTicketsTableExists = true;
    return true;
  } catch {
    return false;
  }
};

const supportTableMissingError = () => ({
  success: false,
  statusCode: 503,
  error:
    "Support tickets table is not available. Please run `npm run migrate` and retry.",
});

const normalizeSupportIssueType = (value) => {
  const normalizedValue = String(value || "").trim();
  if (!normalizedValue) {
    return null;
  }

  for (const issueType of SUPPORT_ISSUE_TYPES) {
    if (issueType.toLowerCase() === normalizedValue.toLowerCase()) {
      return issueType;
    }
  }

  return null;
};

const normalizeSupportStatus = (value) => {
  const normalizedValue = String(value || "").trim().toUpperCase();
  if (!normalizedValue) {
    return "";
  }

  return SUPPORT_STATUS.has(normalizedValue) ? normalizedValue : null;
};

const validateProductMediaFiles = (files = {}) => {
  const images = Array.isArray(files?.images) ? files.images : [];
  const videos = Array.isArray(files?.videos) ? files.videos : [];

  for (const image of images) {
    const extension = getFileExtension(image?.originalname);
    const mimeType = String(image?.mimetype || "").toLowerCase();
    if (
      !SUPPORTED_PRODUCT_IMAGE_EXTENSIONS.has(extension) ||
      !mimeType.startsWith("image/")
    ) {
      return {
        valid: false,
        error:
          "Unsupported image file type. Please upload JPG, JPEG, PNG, GIF, or WEBP images only.",
      };
    }
  }

  for (const video of videos) {
    const extension = getFileExtension(video?.originalname);
    const mimeType = String(video?.mimetype || "").toLowerCase();
    if (
      !SUPPORTED_PRODUCT_VIDEO_EXTENSIONS.has(extension) ||
      !mimeType.startsWith("video/")
    ) {
      return {
        valid: false,
        error:
          "Unsupported video file type. Please upload MP4, MOV, WEBM, or MKV videos only.",
      };
    }
  }

  return { valid: true };
};

const buildSupportTicketNumber = async () => {
  const now = new Date();
  const dateSegment = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
    2,
    "0",
  )}${String(now.getDate()).padStart(2, "0")}`;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const randomSegment = Math.floor(10000 + Math.random() * 90000);
    const ticketNumber = `SUP-${dateSegment}-${randomSegment}`;
    const existing = await SupportTicket.findOne({
      where: { ticket_number: ticketNumber },
      attributes: ["ticket_id"],
    });
    if (!existing) {
      return ticketNumber;
    }
  }

  return `SUP-${dateSegment}-${Date.now().toString().slice(-5)}`;
};

const getSourceRequestExpectedDailyOrdersColumn = async () => {
  if (sourceRequestExpectedDailyOrdersColumn !== undefined) {
    return sourceRequestExpectedDailyOrdersColumn;
  }

  try {
    const tableName = DropshipperSourceRequest.getTableName();
    const table =
      typeof tableName === "string" ? tableName : tableName.tableName;
    const definition = await sequelize.getQueryInterface().describeTable(table);
    const pickColumn = (...columns) =>
      columns.find((column) => Boolean(definition?.[column])) || null;
    sourceRequestExpectedDailyOrdersColumn = pickColumn(
      "expected_daily_orders",
      "expectedDailyOrders",
    );
  } catch (error) {
    sourceRequestExpectedDailyOrdersColumn = null;
  }

  return sourceRequestExpectedDailyOrdersColumn;
};

const otp_fns = {
  getOTP: async () => Math.floor(100000 + Math.random() * 900000).toString(),
};

const constant = {
  get_ip_device: (req) => ({
    ip: req.ip || req.headers["x-forwarded-for"] || null,
    device: req.headers["user-agent"] || null,
    device_browser: req.headers["user-agent"] || null,
  }),
};

const suppliers_login_history = {
  create: async () => null,
};

const SUPPLIER_KYC_STATUS = {
  INCOMPLETE: "incomplete",
  PENDING: "pending",
  VERIFIED: "verified",
  REJECTED: "rejected",
};

const hasText = (value) =>
  typeof value === "string" && value.trim().length > 0;

const toPlainRow = (row) =>
  typeof row?.get === "function" ? row.get({ plain: true }) : row;

const pickFirstNonEmptyText = (...values) => {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }
  return "";
};

let supplierGstColumnsCache = undefined;
const SUPPLIER_GST_COLUMN_CANDIDATES = [
  "supplier_gst_info_id",
  "supplier_id",
  "gst_number",
  "gst_name",
  "gst_validity",
  "gst_status",
  "gst_image",
  "pan_front_image",
  "pan_back_image",
  "pan_image",
  "pan_number",
  "andhar_number",
  "andhar_front_image",
  "andhar_back_image",
  "andhar_image",
  "created_at",
  "updated_at",
  "createdAt",
  "updatedAt",
];
const SUPPLIER_GST_FALLBACK_COLUMNS = new Set([
  "supplier_gst_info_id",
  "supplier_id",
  "gst_number",
  "gst_name",
  "gst_validity",
  "gst_status",
  "gst_image",
  "pan_number",
  "andhar_number",
  "created_at",
  "updated_at",
  "createdAt",
  "updatedAt",
  "pan_image",
  "andhar_image",
]);

const getSupplierGstColumns = async () => {
  if (supplierGstColumnsCache !== undefined) {
    return supplierGstColumnsCache;
  }

  try {
    const tableName = supplier_gst_details.getTableName();
    const table =
      typeof tableName === "string" ? tableName : tableName.tableName;
    const definition = await supplier_gst_details.sequelize
      .getQueryInterface()
      .describeTable(table);
    supplierGstColumnsCache = new Set(Object.keys(definition || {}));
  } catch {
    // Conservative fallback for mixed schemas where split front/back columns
    // may be missing in production.
    supplierGstColumnsCache = SUPPLIER_GST_FALLBACK_COLUMNS;
  }

  return supplierGstColumnsCache;
};

const getSupplierGstQueryableAttributes = async () => {
  const columnSet = await getSupplierGstColumns();
  if (!columnSet) return null;

  const attributes = SUPPLIER_GST_COLUMN_CANDIDATES.filter((column) =>
    columnSet.has(column),
  );
  return attributes.length > 0 ? attributes : null;
};

const normalizeSupplierGstDetails = (row) => {
  if (!row) return null;
  const plain = toPlainRow(row);

  const panImage = pickFirstNonEmptyText(
    plain?.pan_image,
    plain?.pan_front_image,
    plain?.pan_back_image,
  );
  const aadhaarImage = pickFirstNonEmptyText(
    plain?.andhar_image,
    plain?.andhar_front_image,
    plain?.andhar_back_image,
  );

  return {
    ...plain,
    pan_image: panImage || null,
    andhar_image: aadhaarImage || null,
    pan_front_image:
      pickFirstNonEmptyText(plain?.pan_front_image, panImage) || null,
    pan_back_image:
      pickFirstNonEmptyText(plain?.pan_back_image, panImage) || null,
    andhar_front_image:
      pickFirstNonEmptyText(plain?.andhar_front_image, aadhaarImage) || null,
    andhar_back_image:
      pickFirstNonEmptyText(plain?.andhar_back_image, aadhaarImage) || null,
  };
};

const hasCompletedSupplierPersonalDetails = (supplier) =>
  Boolean(
    supplier &&
      hasText(supplier.name) &&
      hasText(supplier.email) &&
      hasText(supplier.number),
  );

const hasCompletedSupplierBankDetails = (bankDetails) =>
  Boolean(
    bankDetails &&
      hasText(bankDetails.account_holder_name) &&
      hasText(bankDetails.account_number) &&
      hasText(bankDetails.ifsc_code),
  );

const hasCompletedSupplierGstDetails = (gstDetails) => {
  const normalized = normalizeSupplierGstDetails(gstDetails);
  const hasPanDocuments =
    hasText(normalized?.pan_image) ||
    (hasText(normalized?.pan_front_image) &&
      hasText(normalized?.pan_back_image));
  const hasAadhaarDocuments =
    hasText(normalized?.andhar_image) ||
    (hasText(normalized?.andhar_front_image) &&
      hasText(normalized?.andhar_back_image));

  return Boolean(
    normalized &&
      hasText(normalized.gst_number) &&
      hasText(normalized.gst_name) &&
      hasText(normalized.pan_number) &&
      hasText(normalized.andhar_number) &&
      hasText(normalized.gst_image) &&
      hasPanDocuments &&
      hasAadhaarDocuments,
  );
};

const normalizeSupplierPersistedStatus = (rawStatus) => {
  if (rawStatus === "verified") return "verified";
  if (rawStatus === "pending") return "pending";
  if (rawStatus === "rejected") return "rejected";
  return null;
};

const getSupplierKycSubmittedAt = (kyc) =>
  kyc?.submitted_at || kyc?.submittedAt || null;

const resolveSupplierKycStatus = ({ supplier, bankDetails, gstDetails, kyc }) => {
  const completedDocuments = {
    personal: hasCompletedSupplierPersonalDetails(supplier),
    bank: hasCompletedSupplierBankDetails(bankDetails),
    gst: hasCompletedSupplierGstDetails(gstDetails),
  };

  const allDocumentsComplete =
    completedDocuments.personal &&
    completedDocuments.bank &&
    completedDocuments.gst;

  const persistedStatus = normalizeSupplierPersistedStatus(kyc?.status);
  const submittedAt = getSupplierKycSubmittedAt(kyc);

  let status = SUPPLIER_KYC_STATUS.INCOMPLETE;
  if (persistedStatus === "verified") {
    status = SUPPLIER_KYC_STATUS.VERIFIED;
  } else if (persistedStatus === "rejected") {
    status = SUPPLIER_KYC_STATUS.REJECTED;
  } else if (persistedStatus === "pending" && submittedAt) {
    status = SUPPLIER_KYC_STATUS.PENDING;
  }

  const rejectionReason =
    status === SUPPLIER_KYC_STATUS.REJECTED && hasText(kyc?.reason)
      ? kyc.reason.trim()
      : "";

  const messageByStatus = {
    [SUPPLIER_KYC_STATUS.INCOMPLETE]: allDocumentsComplete
      ? "KYC documents are complete. Please submit KYC for verification."
      : "KYC not complete. Please complete personal, bank, and GST details.",
    [SUPPLIER_KYC_STATUS.PENDING]:
      "KYC submitted and pending super admin approval.",
    [SUPPLIER_KYC_STATUS.VERIFIED]: "KYC verified.",
    [SUPPLIER_KYC_STATUS.REJECTED]: rejectionReason
      ? `KYC rejected: ${rejectionReason}`
      : "KYC rejected. Please update details and resubmit.",
  };

  return {
    status,
    message: messageByStatus[status],
    rejectionReason,
    canAccessRestrictedFeatures: status === SUPPLIER_KYC_STATUS.VERIFIED,
    completedDocuments,
    submittedAt:
      status === SUPPLIER_KYC_STATUS.PENDING
        ? submittedAt || kyc?.updatedAt || kyc?.createdAt || null
        : submittedAt || kyc?.createdAt || null,
    reviewedAt:
      status === SUPPLIER_KYC_STATUS.VERIFIED ||
      status === SUPPLIER_KYC_STATUS.REJECTED
        ? kyc?.updatedAt || null
        : null,
  };
};

const getBulkOrderConfig = async () => {
  const config = await PlatformSetting.findOne({
    where: { setting_key: "BULK_ORDER_CONFIG" },
  });

  return config?.setting_value || null;
};

const getBulkPriceRefreshMeta = (product, refreshDays) => {
  if (!refreshDays) {
    return {
      refreshDays: null,
      lastUpdatedAt: product.bulk_price_updated_at || null,
      nextRefreshDueAt: null,
      daysUntilDue: null,
      shouldRemind: false,
      isOverdue: false,
    };
  }

  const lastUpdatedAt = product.bulk_price_updated_at
    ? new Date(product.bulk_price_updated_at)
    : product.updatedAt
      ? new Date(product.updatedAt)
      : null;

  if (!lastUpdatedAt) {
    return {
      refreshDays,
      lastUpdatedAt: null,
      nextRefreshDueAt: null,
      daysUntilDue: null,
      shouldRemind: true,
      isOverdue: true,
    };
  }

  const nextRefreshDueAt = new Date(
    lastUpdatedAt.getTime() + refreshDays * MILLISECONDS_IN_A_DAY,
  );
  const remainingMs = nextRefreshDueAt.getTime() - Date.now();
  const daysUntilDue = Math.ceil(remainingMs / MILLISECONDS_IN_A_DAY);
  const isOverdue = remainingMs <= 0;

  return {
    refreshDays,
    lastUpdatedAt,
    nextRefreshDueAt,
    daysUntilDue,
    shouldRemind: isOverdue,
    isOverdue,
  };
};

const attachBulkPriceRefreshMeta = (products, refreshDays) => {
  return products.map((product) => {
    const plainProduct =
      typeof product.toJSON === "function" ? product.toJSON() : product;

    return {
      ...plainProduct,
      bulkPriceRefresh: getBulkPriceRefreshMeta(plainProduct, refreshDays),
    };
  });
};

const parseJSONField = (value, fallbackValue, fieldName) => {
  if (value === undefined || value === null || value === "") {
    return fallbackValue;
  }

  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      throw new Error(`Invalid JSON format for ${fieldName}`);
    }
  }

  return value;
};

const hasProvidedValue = (value) =>
  value !== undefined &&
  value !== null &&
  !(typeof value === "string" && value.trim() === "");

const parseOptionalNonNegativeNumber = (value, fieldName) => {
  if (!hasProvidedValue(value)) {
    return null;
  }

  const parsedValue = Number(String(value).trim());
  if (!Number.isFinite(parsedValue)) {
    throw new Error(`${fieldName} must be a valid number`);
  }

  if (parsedValue < 0) {
    throw new Error(`${fieldName} cannot be negative`);
  }

  return parsedValue;
};

const parseNumberWithDefault = (
  value,
  fieldName,
  defaultValue,
  { min = null, max = null } = {},
) => {
  if (!hasProvidedValue(value)) {
    return defaultValue;
  }

  const parsedValue = Number(String(value).trim());
  if (!Number.isFinite(parsedValue)) {
    throw new Error(`${fieldName} must be a valid number`);
  }

  if (min !== null && parsedValue < min) {
    throw new Error(`${fieldName} must be greater than or equal to ${min}`);
  }

  if (max !== null && parsedValue > max) {
    throw new Error(`${fieldName} must be less than or equal to ${max}`);
  }

  return parsedValue;
};

const parseIntegerWithDefault = (
  value,
  fieldName,
  defaultValue,
  { min = null, max = null } = {},
) => {
  const parsedValue = parseNumberWithDefault(value, fieldName, defaultValue, {
    min,
    max,
  });

  if (!Number.isInteger(parsedValue)) {
    throw new Error(`${fieldName} must be an integer`);
  }

  return parsedValue;
};

const safeRollback = async (transaction) => {
  if (!transaction || transaction.finished) {
    return;
  }
  await transaction.rollback();
};

const parseIdArrayField = (value) => {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }

  if (!Array.isArray(parsed)) {
    return null;
  }

  return parsed
    .map((id) => String(id || "").trim())
    .filter((id) => id.length > 0);
};

const normalizeDimensionCm = (input = {}) => {
  if (Object.prototype.hasOwnProperty.call(input, "dimension_cm")) {
    return input.dimension_cm;
  }
  if (Object.prototype.hasOwnProperty.call(input, "dimensions_cm")) {
    return input.dimensions_cm;
  }
  return undefined;
};

const validateDimensionCm = (dimensionCm) => {
  if (dimensionCm === undefined || dimensionCm === null) {
    return { isValid: true };
  }

  if (
    typeof dimensionCm !== "object" ||
    Array.isArray(dimensionCm) ||
    dimensionCm === null
  ) {
    return {
      isValid: false,
      error: "dimension_cm must be an object with keys: height, width, length",
    };
  }

  const allowedKeys = new Set(["height", "width", "length"]);
  const keys = Object.keys(dimensionCm);

  for (const key of keys) {
    if (!allowedKeys.has(key)) {
      return {
        isValid: false,
        error: `Invalid key in dimension_cm: ${key}`,
      };
    }

    const value = Number(dimensionCm[key]);
    if (!Number.isFinite(value) || value < 0) {
      return {
        isValid: false,
        error: `dimension_cm.${key} must be a non-negative number`,
      };
    }
  }

  return { isValid: true };
};

export const signup_send_otp = async (req) => {
  try {
    const { number } = req.query;
    console.log("number==> 9220774381");
    if (!number) {
      return { status: "failure", msg: "Invalid Number!" };
    }
    // console.log("from seller_const")
    // const number = req.user.number;
    // var otp = await otp_fns.getOTP();
    let otp = 123456;
    // const data = await sellers.update({ otp }, { where: { number } })
    const supplier_exist = await Supplier.findOne({ where: { number } });
    if (supplier_exist) {
      return { status: "success", msg: "Already Registered!" };
    } else {
      const update_supplier = await Supplier.create({
        otp: otp,
        number: number,
      });
      if (update_supplier) {
        return { status: "success", msg: "OTP Sent!" };
      } else {
        return { status: "failure", msg: "Something went wrong!" };
      }
    }
  } catch (e) {
    console.log(e);
    return {
      status: "failure",
      msg: "Something went wrong!",
    };
  }
};

export const signup = async (req) => {
  try {
    const { otp, email, password, number } = req.body;

    if (!otp || !email || !password || !number) {
      return { success: false, error: "All fields are required!" };
    }

    const verify_otp = await Supplier.findOne({ where: { number, otp } });

    if (!verify_otp) {
      return { success: false, error: "Invalid OTP!" };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await Supplier.update(
      { email, password: hashedPassword },
      { where: { number } },
    );
    return { success: true, data: result };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const signup_verify_otp = async (req, number, login_from) => {
  try {
    if (!req.body.OTP) {
      return { status: "failure", msg: "Invalid OTP!" };
    }
    const error_otp = await otp_fns.getOTP();
    const supplier_exist = await Supplier.findOne({ where: { number } });
    if (supplier_exist) {
      if (req.body.OTP == supplier_exist.otp) {
        const ot = await otp_fns.getOTP();
        const update_supplier = await Supplier.update(
          { signup_otp_status: true, verified: true, otp: ot },
          {
            where: {
              number,
            },
          },
        );
        if (update_supplier[0]) {
          if (login_from !== null) {
            const ip_dt = constant.get_ip_device(req);
            await suppliers_login_history.create({
              supplier_id: supplier_exist.supplier_id,
              login_from: login_from,
              ip: ip_dt.ip,
              device: ip_dt.device,
              browser: ip_dt.device_browser,
            });
            return { status: "success" };
          } else {
            return {
              status: "success",
              supplier_id: supplier_exist.supplier_id,
            };
          }
        } else {
          await Supplier.update({ otp: error_otp }, { where: { number } });
          return { status: "failure", msg: "Something went wrong!" };
        }
      } else {
        await Supplier.update({ otp: error_otp }, { where: { number } });
        return { status: "failure", msg: "Incorrect OTP!" };
      }
    } else {
      return { status: "failure", msg: "Supplier Not Exist!" };
    }
  } catch (e) {
    console.log(e);
    return {
      status: "failure",
      msg: catch_error_msg,
    };
  }
};

export const get_bulk_price_refresh_reminders = async (req) => {
  try {
    const supplierId = req.user.supplierId;
    const role = req.user.role;

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required!" };
    }

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    const bulkConfig = await getBulkOrderConfig();
    const refreshDays = bulkConfig?.supplierBulkPriceRefreshDays || null;

    if (!refreshDays) {
      return {
        success: false,
        error: "supplierBulkPriceRefreshDays is not configured",
      };
    }

    const products = await Product.findAll({
      where: { supplier_id: supplierId },
      order: [["updatedAt", "DESC"]],
    });

    const productsWithRefresh = attachBulkPriceRefreshMeta(
      products,
      refreshDays,
    );
    const dueProducts = productsWithRefresh.filter(
      (product) => product.bulkPriceRefresh?.shouldRemind,
    );

    return {
      success: true,
      data: {
        refreshDays,
        count: dueProducts.length,
        products: dueProducts,
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const get_submitted_source_requests = async (req) => {
  try {
    const supplierId = req.user.supplierId;
    const role = req.user.role;

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required!" };
    }

    // Supplier JWTs in some environments may not always include `role`.
    if (role != null && role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    const requests = await DropshipperSourceRequest.findAll({
      where: {
        status: { [Op.in]: ["IN_REVIEW", "PENDING"] },
      },
      order: [["createdAt", "DESC"]],
    });

    if (requests.length === 0) {
      return {
        success: true,
        data: {
          count: 0,
          requests: [],
        },
      };
    }

    const requestIds = requests.map((request) => request.request_id);
    const requestIdSet = new Set(requestIds.map((id) => String(id).toLowerCase()));
    const sourceRequestColumnPresent = await hasProductSourceRequestColumn();
    const approvedCountMap = new Map();
    const startedRequestIds = new Set();

    if (sourceRequestColumnPresent) {
      const approvedCounts = await Product.findAll({
        where: {
          source_request_id: { [Op.in]: requestIds },
          approval_status: "approved",
        },
        attributes: [
          "source_request_id",
          [sequelize.fn("COUNT", sequelize.col("product_id")), "approvedCount"],
        ],
        group: ["source_request_id"],
        raw: true,
      });

      approvedCounts.forEach((row) => {
        if (!row?.source_request_id) return;
        approvedCountMap.set(
          String(row.source_request_id).toLowerCase(),
          Number(row.approvedCount || 0),
        );
      });

      const startedRequests = await Product.findAll({
        where: {
          source_request_id: { [Op.in]: requestIds },
          supplier_id: supplierId,
        },
        attributes: ["source_request_id"],
        raw: true,
      });

      startedRequests.forEach((row) => {
        if (!row?.source_request_id) return;
        startedRequestIds.add(String(row.source_request_id).toLowerCase());
      });
    } else {
      const approvedProducts = await Product.findAll({
        where: { approval_status: "approved" },
        attributes: ["description"],
        raw: true,
      });

      approvedProducts.forEach((product) => {
        const requestId = extractSourceRequestIdFromText(product?.description);
        if (!requestId) return;
        const key = String(requestId).toLowerCase();
        if (!requestIdSet.has(key)) return;
        approvedCountMap.set(key, (approvedCountMap.get(key) || 0) + 1);
      });

      const supplierProducts = await Product.findAll({
        where: {
          supplier_id: supplierId,
          approval_status: { [Op.in]: ["draft", "submitted", "approved"] },
        },
        attributes: ["description"],
        raw: true,
      });

      supplierProducts.forEach((product) => {
        const requestId = extractSourceRequestIdFromText(product?.description);
        if (!requestId) return;
        const key = String(requestId).toLowerCase();
        if (!requestIdSet.has(key)) return;
        startedRequestIds.add(key);
      });
    }

    const approvedRequestIds = requestIds.filter((requestId) => {
      const key = String(requestId).toLowerCase();
      return (approvedCountMap.get(key) || 0) > 0;
    });

    // Keep source request lifecycle in sync for old/stale records.
    if (approvedRequestIds.length > 0) {
      try {
        await DropshipperSourceRequest.update(
          { status: "FULFILLED" },
          {
            where: {
              request_id: { [Op.in]: approvedRequestIds },
            },
          },
        );
      } catch {
        // Non-blocking; listing API should still return data.
      }
    }

    const expectedDailyOrdersColumn =
      await getSourceRequestExpectedDailyOrdersColumn();
    const queryInterface = sequelize.getQueryInterface();
    const tableName = DropshipperSourceRequest.getTableName();

    const mapped = await Promise.all(
      requests.map(async (request) => {
        const plain = request.toJSON();
        let expectedDailyOrders = null;

        if (expectedDailyOrdersColumn) {
          try {
            expectedDailyOrders = await queryInterface.rawSelect(
              tableName,
              { where: { request_id: plain.request_id } },
              expectedDailyOrdersColumn,
            );
          } catch (error) {
            expectedDailyOrders = null;
          }
        }

        const requestIdKey = String(plain.request_id).toLowerCase();
        const approvedSuppliersCount = approvedCountMap.get(requestIdKey) || 0;
        const alreadyStarted = startedRequestIds.has(requestIdKey);
        const hasApprovedListing = approvedSuppliersCount > 0;

        return {
          requestId: plain.request_id,
          productName: plain.product_name,
          productCategory: plain.product_category,
          productImageUrl: plain.product_image_url || plain.product_url || null,
          productUrl: plain.product_url || plain.product_image_url || null,
          expectedPrice: plain.expected_price,
          expectedDailyOrders:
            expectedDailyOrders == null ? null : Number(expectedDailyOrders),
          status: plain.status,
          submittedAt: plain.createdAt,
          approvedSuppliersCount,
          hasApprovedListing,
          alreadyStartedBySupplier: alreadyStarted,
        };
      }),
    );

    // Show open requests that are not fulfilled and not already started by current supplier.
    const data = mapped.filter(
      (request) =>
        !request.hasApprovedListing &&
        !request.alreadyStartedBySupplier,
    );

    return {
      success: true,
      data: {
        count: data.length,
        requests: data,
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const get_supplier_bulk_orders = async (req) => {
  try {
    const supplierId = req.user.supplierId;
    const role = req.user.role;

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required!" };
    }

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    const orders = await Order.findAll({
      where: {
        supplier_id: supplierId,
        order_type: "BULK",
        payment_status: "VERIFIED",
      },
      order: [["createdAt", "DESC"]],
    });

    const orderIds = orders.map((order) => order.order_id);
    const productIds = [
      ...new Set(orders.map((order) => order.product_id).filter(Boolean)),
    ];
    const payments = orderIds.length
      ? await Payment.findAll({
          where: { order_id: orderIds },
          order: [["created_at", "DESC"]],
        })
      : [];

    const products = productIds.length
      ? await Product.findAll({
          where: { product_id: productIds },
          attributes: ["product_id", "title"],
        })
      : [];

    const productTitleById = new Map(
      products.map((product) => [product.product_id, product.title]),
    );

    const latestPaymentByOrder = new Map();
    for (const payment of payments) {
      if (!latestPaymentByOrder.has(payment.order_id)) {
        latestPaymentByOrder.set(payment.order_id, payment);
      }
    }

    const data = orders.map((order) => {
      const plain = order.toJSON();
      const latestPayment = latestPaymentByOrder.get(plain.order_id);

      return {
        orderId: plain.order_id,
        invoiceNumber: plain.invoice_number,
        productId: plain.product_id,
        productTitle: productTitleById.get(plain.product_id) || null,
        quantity: plain.quantity,
        customerName: plain.customer_name,
        customerPhone: plain.customer_phone,
        customerEmail: plain.user_business_details?.customerEmail || null,
        deliveryAddress: plain.shipping_address,
        unitBulkPrice: plain.unit_bulk_price,
        totalPayable: plain.total_payable,
        supplierPayoutAmount: plain.supplier_payout_amount,
        supplierPayoutStatus: plain.supplier_payout_status,
        orderStatus: plain.order_status,
        paymentStatus: plain.payment_status,
        transactionReference:
          plain.transaction_reference || latestPayment?.transaction_ref || null,
        submittedAt: plain.createdAt,
      };
    });

    return {
      success: true,
      data: {
        count: data.length,
        orders: data,
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const login = async (req, res) => {
  try {
    const { emailOrNumber, password } = req.body;

    const supplier = await Supplier.findOne({
      where: {
        [Op.or]: [{ email: emailOrNumber }, { number: emailOrNumber }],
      },
    });

    if (!supplier) {
      return { success: false, error: "Invalid Credentials!" };
    }

    const isMatch = await bcrypt.compare(password, supplier.password);

    if (!isMatch) {
      return { success: false, error: "Invalid Credentials!" };
    }

    // 🔑 Tokens
    const accessToken = jwt.sign(
      { supplierId: supplier.supplier_id, role: "SUPPLIER" },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: "1d" },
    );

    const refreshToken = jwt.sign(
      { supplierId: supplier.supplier_id, role: "SUPPLIER" },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: "7d" },
    );

    // 🍪 Cookies
    res.cookie("access_token", accessToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: 24 * 60 * 60 * 1000,
    });

    res.cookie("refresh_token", refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    // Exclude password from response
    const { password: _, ...supplierData } = supplier.toJSON();

    return {
      success: true,
      token: accessToken,
      refreshToken,
      data: supplierData,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const logout = async (req, res) => {
  try {
    res.clearCookie("access_token");
    res.clearCookie("refresh_token");
    return { success: true, message: "Logged out successfully" };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const change_supplier_password = async (req) => {
  try {
    const { supplierId, role } = req.user || {};

    if (!supplierId || role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    const confirmPassword = String(req.body?.confirmPassword || "");

    if (!currentPassword || !newPassword || !confirmPassword) {
      return {
        success: false,
        error: "currentPassword, newPassword and confirmPassword are required",
      };
    }

    if (newPassword !== confirmPassword) {
      return {
        success: false,
        error: "New password and confirm password do not match",
      };
    }

    if (currentPassword === newPassword) {
      return {
        success: false,
        error: "New password must be different from old password",
      };
    }

    const supplier = await Supplier.findOne({
      where: { supplier_id: supplierId },
      attributes: ["supplier_id", "email", "password"],
    });

    if (!supplier) {
      return { success: false, error: "Supplier not found" };
    }

    if (!supplier.password) {
      return {
        success: false,
        error: "Password is not set for this account. Please contact support.",
      };
    }

    const isMatch = await bcrypt.compare(currentPassword, supplier.password);
    if (!isMatch) {
      return { success: false, error: "Current password is incorrect" };
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    supplier.password = hashedPassword;
    await supplier.save();

    // Keep linked user credential in sync when a supplier user record exists.
    if (supplier.email) {
      const linkedUser = await User.findOne({
        where: { role: "SUPPLIER", email: supplier.email },
        attributes: ["user_id", "password"],
      });

      if (linkedUser) {
        linkedUser.password = hashedPassword;
        await linkedUser.save();
      }
    }

    return { success: true, message: "Password changed successfully" };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const create_support_ticket = async (req) => {
  try {
    const { supplierId, role } = req.user || {};
    if (!supplierId || role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    const subject = String(req.body?.subject || "").trim();
    const issueType = normalizeSupportIssueType(
      req.body?.issueType ?? req.body?.issue_type,
    );
    const description = String(req.body?.description || "").trim();
    const ccEmail = String(req.body?.ccEmail ?? req.body?.cc_email ?? "").trim();
    const priorityRaw = String(req.body?.priority || "MEDIUM").trim().toUpperCase();
    const priority = SUPPORT_PRIORITY.has(priorityRaw) ? priorityRaw : "MEDIUM";

    if (!subject || subject.length < 5) {
      return { success: false, error: "Subject must be at least 5 characters long." };
    }

    if (subject.length > 180) {
      return { success: false, error: "Subject cannot exceed 180 characters." };
    }

    if (!issueType) {
      return { success: false, error: "Please select a valid issue type." };
    }

    const plainDescription = toPlainText(description);
    if (!plainDescription || plainDescription.length < 10) {
      return {
        success: false,
        error: "Description must be at least 10 characters long.",
      };
    }

    if (ccEmail && !isValidEmail(ccEmail)) {
      return { success: false, error: "CC email is invalid." };
    }

    const supplier = await Supplier.findByPk(supplierId, {
      attributes: ["supplier_id", "email"],
    });
    if (!supplier) {
      return { success: false, error: "Supplier not found." };
    }

    const attachments = (Array.isArray(req.files) ? req.files : []).map((file) => ({
      fileName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      url: publicFileUrl(req, file),
    }));

    const supportTableAvailable = await hasSupportTicketsTable();
    if (!supportTableAvailable) {
      return supportTableMissingError();
    }

    const ticketNumber = await buildSupportTicketNumber();
    const ticket = await SupportTicket.create({
      ticket_number: ticketNumber,
      supplier_id: supplierId,
      requester_email: supplier.email || "support@unicsi.com",
      cc_email: ccEmail || null,
      subject,
      issue_type: issueType,
      description,
      attachments,
      priority,
      status: "OPEN",
    });

    return {
      success: true,
      message: "Support ticket created successfully.",
      data: ticket,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const get_support_tickets = async (req) => {
  try {
    const { supplierId, role } = req.user || {};
    if (!supplierId || role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    const page = Math.max(1, parseInt(req.query?.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query?.limit, 10) || 20),
    );
    const offset = (page - 1) * limit;
    const statusFilterRaw = String(req.query?.status || "").trim();
    const statusFilter = normalizeSupportStatus(statusFilterRaw);
    const search = String(req.query?.search || "").trim();
    if (statusFilterRaw && statusFilter === null) {
      return {
        success: false,
        error:
          "Invalid status filter. Allowed values: OPEN, IN_PROGRESS, RESOLVED, CLOSED.",
      };
    }

    const where = { supplier_id: supplierId };
    if (statusFilter) {
      where.status = statusFilter;
    }
    if (search) {
      where[Op.or] = [
        { ticket_number: { [Op.iLike]: `%${search}%` } },
        { subject: { [Op.iLike]: `%${search}%` } },
      ];
    }

    const supportTableAvailable = await hasSupportTicketsTable();
    if (!supportTableAvailable) {
      return supportTableMissingError();
    }

    const count = Number(await SupportTicket.count({ where })) || 0;
    const rows = await SupportTicket.findAll({
      where,
      attributes: [
        "ticket_id",
        "ticket_number",
        "subject",
        "issue_type",
        "status",
        "priority",
        "created_at",
        "updated_at",
      ],
      order: [["created_at", "DESC"]],
      limit,
      offset,
    });

    return {
      success: true,
      data: {
        tickets: rows,
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit),
        },
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const get_support_ticket_by_id = async (req) => {
  try {
    const { supplierId, role } = req.user || {};
    const ticketReference = String(req.params?.ticket_id || "").trim();

    if (!supplierId || role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!ticketReference) {
      return { success: false, error: "Ticket ID is required." };
    }

    const supportTableAvailable = await hasSupportTicketsTable();
    if (!supportTableAvailable) {
      return supportTableMissingError();
    }

    const where = { supplier_id: supplierId };
    if (UUID_REGEX.test(ticketReference)) {
      where.ticket_id = ticketReference;
    } else {
      where.ticket_number = ticketReference;
    }

    const ticket = await SupportTicket.findOne({ where });

    if (!ticket) {
      return { success: false, error: "Support ticket not found." };
    }

    return {
      success: true,
      data: ticket,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const profile = async (req) => {
  try {
    // get supplier id from token
    const { supplierId, role } = req.user;

    if (!supplierId || !role) {
      return { success: false, error: "Unauthorized" };
    }

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized" };
    }

    // get supplier details
    const supplier = await Supplier.findOne({
      where: { supplier_id: supplierId },
    });

    // check if supplier exists
    if (!supplier) {
      return { success: false, error: "Supplier not found" };
    }
    return { success: true, data: supplier };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const updateProfile = async (req) => {
  try {
    const { supplierId, role } = req.user;

    if (role !== "supplier") {
      return { success: false, error: "Unauthorized" };
    }

    const supplier = await Supplier.update(req.body, {
      where: { supplier_id: supplierId },
    });
    return { success: true, data: supplier };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const updatePassword = async (req) => {
  try {
    const { supplierId, role } = req.user;

    if (role !== "supplier") {
      return { success: false, error: "Unauthorized" };
    }

    const supplier = await Supplier.update(req.body, {
      where: { supplier_id: supplierId },
    });
    return { success: true, data: supplier };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const add_bank_details = async (req) => {
  try {
    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized" };
    }

    if (!supplierId) {
      return { success: false, error: "Unauthorized" };
    }

    if (
      !req.body.holderName ||
      !req.body.accountNumber ||
      !req.body.reAccountNumber ||
      !req.body.ifsc
    ) {
      return { success: false, error: "All fields are required!" };
    }

    const { holderName, accountNumber, reAccountNumber, ifsc } = req.body;

    const payload = {
      account_number: accountNumber,
      ifsc_code: ifsc,
      account_holder_name: holderName,
      bank_name: "",
      supplier_id: supplierId,
      branch_name: "",
    };

    // const is_exist = await supplier_bank_details.findOne({ where: { supplier_id: supplierId } });

    const data = await supplier_bank_details.create(payload);
    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Bank Details not added!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const add_gst_details = async (req) => {
  try {
    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized" };
    }

    const { gstName, gstNumber, panCardNumber, adharCardNumber } = req.body;

    if (!gstName || !gstNumber || !panCardNumber || !adharCardNumber) {
      return { success: false, error: "All fields are required!" };
    }

    const gstFile = req.files?.gstCertificate?.[0];
    const panFrontFile = req.files?.panCardFrontImage?.[0];
    const panBackFile = req.files?.panCardBackImage?.[0];
    const adharFrontFile = req.files?.adharCardFrontImage?.[0];
    const adharBackFile = req.files?.adharCardBackImage?.[0];

    const gstAttributes = await getSupplierGstQueryableAttributes();
    const gstColumns = await getSupplierGstColumns();
    const hasGstColumn = (columnName) =>
      Boolean(gstColumns && gstColumns.has(columnName));

    const existingGstDetails = await supplier_gst_details.findOne({
      where: { supplier_id: supplierId },
      ...(gstAttributes ? { attributes: gstAttributes } : {}),
      order: [
        ["updated_at", "DESC"],
        ["created_at", "DESC"],
      ],
    });
    const normalizedExistingGstDetails =
      normalizeSupplierGstDetails(existingGstDetails);

    const gstImage = gstFile
      ? publicFileUrl(req, gstFile)
      : normalizedExistingGstDetails?.gst_image || null;
    const panFrontImage = panFrontFile ? publicFileUrl(req, panFrontFile) : "";
    const panBackImage = panBackFile ? publicFileUrl(req, panBackFile) : "";
    const aadhaarFrontImage = adharFrontFile
      ? publicFileUrl(req, adharFrontFile)
      : "";
    const aadhaarBackImage = adharBackFile
      ? publicFileUrl(req, adharBackFile)
      : "";

    const panImage =
      pickFirstNonEmptyText(
        panFrontImage,
        panBackImage,
        normalizedExistingGstDetails?.pan_image,
        normalizedExistingGstDetails?.pan_front_image,
        normalizedExistingGstDetails?.pan_back_image,
      ) || null;
    const aadhaarImage =
      pickFirstNonEmptyText(
        aadhaarFrontImage,
        aadhaarBackImage,
        normalizedExistingGstDetails?.andhar_image,
        normalizedExistingGstDetails?.andhar_front_image,
        normalizedExistingGstDetails?.andhar_back_image,
      ) || null;

    const gstPayload = {
      gst_number: gstNumber,
      gst_name: gstName,
      pan_number: panCardNumber,
      andhar_number: adharCardNumber,
      gst_image: gstImage,
      gst_validity: new Date(),
      gst_status: true,
      supplier_id: supplierId,
    };

    if (hasGstColumn("pan_front_image")) {
      gstPayload.pan_front_image =
        pickFirstNonEmptyText(
          panFrontImage,
          normalizedExistingGstDetails?.pan_front_image,
          panImage,
        ) || null;
    }
    if (hasGstColumn("pan_back_image")) {
      gstPayload.pan_back_image =
        pickFirstNonEmptyText(
          panBackImage,
          normalizedExistingGstDetails?.pan_back_image,
          panImage,
        ) || null;
    }
    if (hasGstColumn("pan_image")) {
      gstPayload.pan_image = panImage;
    }
    if (hasGstColumn("andhar_front_image")) {
      gstPayload.andhar_front_image =
        pickFirstNonEmptyText(
          aadhaarFrontImage,
          normalizedExistingGstDetails?.andhar_front_image,
          aadhaarImage,
        ) || null;
    }
    if (hasGstColumn("andhar_back_image")) {
      gstPayload.andhar_back_image =
        pickFirstNonEmptyText(
          aadhaarBackImage,
          normalizedExistingGstDetails?.andhar_back_image,
          aadhaarImage,
        ) || null;
    }
    if (hasGstColumn("andhar_image")) {
      gstPayload.andhar_image = aadhaarImage;
    }

    // return { success: true, data:  gstPayload};

    // if (is_exist) {
    //   return res.json({ success: false, msg: "GST Details exist!" });
    // }

    let data = null;
    if (existingGstDetails) {
      data = await existingGstDetails.update(gstPayload);
    } else {
      data = await supplier_gst_details.create(gstPayload);
    }

    return { success: true, data: normalizeSupplierGstDetails(data) };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const getAllSupplier = async () => {
  try {
    const result = await Supplier.findAll();
    return { success: true, data: result };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const add_products = async (req) => {
  let transaction = null;

  try {
    const { supplierId, role } = req.user || {};

    /**
     * AUTH VALIDATION
     */
    if (!supplierId || role !== "SUPPLIER") {
      return {
        success: false,
        error: "Unauthorized - Only suppliers can add products",
      };
    }

    let {
      title,
      description,
      brand,
      approval_status,
      options,
      variants,
      source_request_id,
    } = req.body;
    const categoryIdRaw = req.body.category_id ?? req.body.categoryId;
    const categoryId =
      categoryIdRaw === undefined || categoryIdRaw === null
        ? null
        : String(categoryIdRaw).trim();
    const sourceRequestId = normalizeSourceRequestId(
      source_request_id ?? req.body.sourceRequestId,
    );

    title = String(title || "").trim();
    description = String(description || "").trim();
    brand = String(brand || "").trim();
    approval_status = String(approval_status || "").trim().toLowerCase();

    if (sourceRequestId && !UUID_REGEX.test(sourceRequestId)) {
      return {
        success: false,
        error: "Invalid source request ID. Please refresh and try again.",
      };
    }

    if (categoryId && !UUID_REGEX.test(categoryId)) {
      return {
        success: false,
        error: "Invalid category ID. Please choose a valid category.",
      };
    }

    if (!["draft", "submitted"].includes(approval_status)) {
      return {
        success: false,
        error: "approval_status must be either draft or submitted",
      };
    }

    options = parseJSONField(options, [], "options");
    variants = parseJSONField(variants, [], "variants");

    const mediaValidation = validateProductMediaFiles(req.files || {});
    if (!mediaValidation.valid) {
      return {
        success: false,
        error: mediaValidation.error,
      };
    }

    /**
     * CATEGORY VALIDATION (when provided)
     */
    if (categoryId != null && categoryId !== "") {
      const category = await Category.findOne({
        where: { id: categoryId, is_active: true },
      });
      if (!category) {
        return {
          success: false,
          error:
            "Invalid or inactive category. Please choose an active category.",
        };
      }
    }

    /**
     * BASIC VALIDATION
     */
    if (!title || !description || !brand || !approval_status) {
      return {
        success: false,
        error: "title, description, brand, approval_status are required",
      };
    }

    if (!Array.isArray(variants) || variants.length === 0) {
      return {
        success: false,
        error: "At least one variant is required",
      };
    }

    if (title.length > 100) {
      return {
        success: false,
        error: "Title must be less than 100 characters",
      };
    }

    if (description.length > 10000) {
      return {
        success: false,
        error: "Description too long",
      };
    }

    const mrp = parseOptionalNonNegativeNumber(req.body.mrp, "MRP");
    const bulkPrice = parseOptionalNonNegativeNumber(
      req.body.bulk_price,
      "Bulk price",
    );
    const transferPrice = parseOptionalNonNegativeNumber(
      req.body.transfer_price,
      "Transfer price",
    );
    let gstRate = parseNumberWithDefault(req.body.gst_rate, "GST rate", 0.18, {
      min: 0,
      max: 100,
    });
    if (gstRate > 1) {
      gstRate = gstRate / 100;
    }
    const minimumOrderQuantity = parseIntegerWithDefault(
      req.body.minimum_order_quantity,
      "Minimum order quantity",
      10,
      { min: 1 },
    );
    const bulkPriceRefreshDays = parseIntegerWithDefault(
      req.body.bulk_price_refresh_days,
      "Bulk price refresh days",
      20,
      { min: 1 },
    );

    transaction = await sequelize.transaction();

    const sourceRequestColumnPresent = await hasProductSourceRequestColumn();

    if (sourceRequestId) {
      const request = await DropshipperSourceRequest.findOne({
        where: { request_id: sourceRequestId },
        transaction,
      });

      if (!request) {
        await transaction.rollback();
        return {
          success: false,
          error: "Source request not found. Please refresh and try again.",
        };
      }

      const sourceRequestStatus = String(request.status || "").toUpperCase();
      if (!["IN_REVIEW", "PENDING"].includes(sourceRequestStatus)) {
        await transaction.rollback();
        return {
          success: false,
          error:
            "This product requirement is no longer open for sourcing. Please choose another request.",
        };
      }

      let approvedCount = 0;
      if (sourceRequestColumnPresent) {
        approvedCount = await Product.count({
          where: {
            source_request_id: sourceRequestId,
            approval_status: "approved",
          },
          transaction,
        });
      } else {
        const approvedProducts = await Product.findAll({
          where: { approval_status: "approved" },
          attributes: ["description"],
          transaction,
          raw: true,
        });

        approvedCount = approvedProducts.filter((product) => {
          const mappedId = extractSourceRequestIdFromText(product?.description);
          return (
            mappedId &&
            String(mappedId).toLowerCase() === String(sourceRequestId).toLowerCase()
          );
        }).length;
      }

      if (approvedCount > 0) {
        await request.update({ status: "FULFILLED" }, { transaction });
        await transaction.rollback();
        return {
          success: false,
          error:
            "This product requirement has already been fulfilled by an approved supplier.",
        };
      }

      let existingSupplierEntry = null;
      if (sourceRequestColumnPresent) {
        existingSupplierEntry = await Product.findOne({
          where: {
            supplier_id: supplierId,
            source_request_id: sourceRequestId,
            approval_status: { [Op.in]: ["draft", "submitted", "approved"] },
          },
          attributes: ["product_id"],
          transaction,
        });
      } else {
        const supplierProducts = await Product.findAll({
          where: {
            supplier_id: supplierId,
            approval_status: { [Op.in]: ["draft", "submitted", "approved"] },
          },
          attributes: ["product_id", "description"],
          transaction,
          raw: true,
        });

        existingSupplierEntry =
          supplierProducts.find((product) => {
            const mappedId = extractSourceRequestIdFromText(product?.description);
            return (
              mappedId &&
              String(mappedId).toLowerCase() ===
                String(sourceRequestId).toLowerCase()
            );
          }) || null;
      }

      if (existingSupplierEntry) {
        await transaction.rollback();
        return {
          success: false,
          error:
            "You have already started this product requirement. Please continue from Manage Products.",
        };
      }
    }

    /**
     * CREATE PRODUCT
     */

    // Create product with all relevant fields
    const initialBasePrice =
      transferPrice === null
        ? null
        : Math.round(Number(transferPrice) * 100) / 100;

    const productPayload = {
      supplier_id: supplierId,
      title,
      description: attachSourceRequestMarker(description, sourceRequestId),
      brand,
      approval_status,
      category_id: categoryId || null,
      mrp,
      bulk_price: bulkPrice,
      transfer_price: transferPrice,
      base_price: initialBasePrice,
      gst_rate: gstRate,
      minimum_order_quantity: minimumOrderQuantity,
      bulk_price_refresh_days: bulkPriceRefreshDays,
    };

    if (sourceRequestColumnPresent && sourceRequestId) {
      productPayload.source_request_id = sourceRequestId;
    }

    const product = await Product.create(productPayload, { transaction });

    const productId = product.product_id;

    /**
     * SAVE PRODUCT IMAGES
     */
    let imagesCount = 0;
    if (req.files && req.files.images && req.files.images.length) {
      const imagesPayload = req.files.images.map((file, index) => ({
        product_id: productId,
        image_url: publicFileUrl(req, file),
        sort_order: index,
      }));
      await ProductImage.bulkCreate(imagesPayload, { transaction });
      imagesCount = imagesPayload.length;
    }

    /**
     * SAVE PRODUCT VIDEOS
     */
    let videosCount = 0;
    if (req.files && req.files.videos && req.files.videos.length) {
      const videosPayload = req.files.videos.map((file) => ({
        product_id: productId,
        video_url: publicFileUrl(req, file),
        video_type: "YOUTUBE",
      }));
      await ProductVideo.bulkCreate(videosPayload, { transaction });
      videosCount = videosPayload.length;
    }

    /**
     * CREATE PRODUCT OPTIONS
     */
    const optionMap = {};
    let optionsCount = 0;

    if (Array.isArray(options) && options.length > 0) {
      for (const option of options) {
        if (!option.name) {
          throw new Error("Option name is required");
        }

        const createdOption = await ProductOption.create(
          {
            product_id: productId,
            name: option.name,
            position: option.position || 1,
          },
          { transaction },
        );

        optionMap[option.name] = createdOption.option_id;

        optionsCount++;

        /**
         * CREATE OPTION VALUES
         */
        if (Array.isArray(option.values) && option.values.length > 0) {
          const valuesPayload = option.values.map((value) => ({
            option_id: createdOption.option_id,
            value,
          }));

          await ProductOptionValue.bulkCreate(valuesPayload, {
            transaction,
          });
        }
      }
    }

    /**
     * FETCH SUPPLIER & CATEGORY FOR SKU GENERATION
     */
    const supplier = await Supplier.findByPk(supplierId, {
      attributes: ["name"],
      transaction,
    });
    let category = null;
    if (categoryId) {
      category = await Category.findByPk(categoryId, {
        attributes: ["name", "slug"],
        transaction,
      });
    }

    /**
     * AUTO-GENERATE SKUs FOR VARIANTS THAT DON'T HAVE ONE
     */
    const variantsNeedingSku = variants.filter((v) => !v.sku).length;
    let autoSkus = [];
    if (variantsNeedingSku > 0) {
      autoSkus = await generateSkuBatch({
        category,
        supplierName: supplier?.name,
        count: variantsNeedingSku,
        transaction,
      });
    }
    let autoSkuIndex = 0;

    /**
     * CREATE VARIANTS
     */
    const createdVariants = [];

    for (const variant of variants) {
      // Auto-generate SKU if not provided
      if (!variant.sku) {
        variant.sku = autoSkus[autoSkuIndex++];
      }

      const variantPrice =
        transferPrice !== null
          ? transferPrice
          : (variant.price !== undefined ? variant.price : variant.variant_price);
      const inventoryQuantity =
        variant.inventory_quantity !== undefined
          ? variant.inventory_quantity
          : (variant.variant_stock ?? 0);
      const dimensionCm = normalizeDimensionCm(variant);
      const dimensionValidation = validateDimensionCm(dimensionCm);

      if (variantPrice === undefined || variantPrice === null) {
        throw new Error(
          "Transfer price is required. To change variant price, change transfer price.",
        );
      }

      if (dimensionCm === undefined || dimensionCm === null) {
        throw new Error("dimension_cm is required for each variant");
      }

      if (!dimensionValidation.isValid) {
        throw new Error(dimensionValidation.error);
      }

      const existingSku = await ProductVariant.findOne({
        where: { sku: variant.sku },
      });

      if (existingSku) {
        throw new Error(`SKU already exists: ${variant.sku}`);
      }

      const baseAttrs =
        variant.attributes && typeof variant.attributes === "object"
          ? { ...variant.attributes }
          : {};
      const mergedAttributes = { ...baseAttrs, dimension_cm: dimensionCm };

      const variantRecord = await ProductVariant.create(
        {
          product_id: productId,
          sku: variant.sku,
          title: variant.title ?? variant.variant_name,
          price: variantPrice,
          compare_at_price: variant.compare_at_price,
          inventory_quantity: inventoryQuantity,
          weight_grams: variant.weight_grams,
          option1: variant.option1,
          option2: variant.option2,
          option3: variant.option3,
          attributes: mergedAttributes,
          dimension_cm: dimensionCm,
        },
        { transaction },
      );

      /**
       * INVENTORY RECORD
       */
      await Inventory.create(
        {
          product_id: productId,
          variant_id: variantRecord.variant_id,
          sku: variant.sku,
          available_stock: inventoryQuantity,
        },
        { transaction },
      );

      createdVariants.push(variantRecord);
    }

    /**
     * COMMIT TRANSACTION
     */
    await transaction.commit();

    return {
      success: true,
      message: "Product created successfully",
    };
  } catch (error) {
    await safeRollback(transaction);

    console.error("Add product error:", error);

    const dbCode = error?.original?.code || error?.parent?.code || error?.code;
    if (dbCode === "25P02") {
      return {
        success: false,
        error:
          "Database transaction failed due to an earlier invalid query value. Please verify product pricing/category values and try again.",
      };
    }

    return {
      success: false,
      error: error.message || "Failed to create product",
    };
  }
};

export const get_products = async (req) => {
  try {
    const bulkConfig = await getBulkOrderConfig();
    const refreshDays = bulkConfig?.supplierBulkPriceRefreshDays || null;

    // Pagination params
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));
    const offset = (page - 1) * limit;

    const count = Number(
      await Product.count({ where: { supplier_id: req.user.supplierId } }),
    ) || 0;
    const products = await Product.findAll({
      where: { supplier_id: req.user.supplierId },
      include: [
        {
          model: ProductVariant,
          as: "variants",
        },
        {
          model: ProductImage,
          as: "images",
        },
        {
          model: ProductVideo,
          as: "videos",
        },
      ],
      attributes: {
        include: [
          [
            sequelize.literal(
              `(SELECT COUNT(*) FROM product_images WHERE product_images.product_id = products.product_id)`,
            ),
            "imageCount",
          ],
          [
            sequelize.literal(
              `(SELECT COUNT(*) FROM product_videos WHERE product_videos.product_id = products.product_id)`,
            ),
            "videoCount",
          ],
        ],
      },
      order: [
        ["updated_at", "DESC"],
        ["product_id", "DESC"],
      ],
      limit,
      offset,
    });

    return {
      success: true,
      data: {
        products: attachBulkPriceRefreshMeta(products, refreshDays),
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit),
        },
      },
    };
  } catch (error) {
    console.error("[v0] Get products error:", error);
    return { success: false, error: error.message || "Failed to get products" };
  }
};

export const update_product = async (req) => {
  const t = await sequelize.transaction();
  try {
    const product_id = req.params.product_id;
    const supplier_id = req.user.supplierId;
    const role = req.user.role;

    if (!supplier_id) {
      await t.rollback();
      return { success: false, error: "Supplier ID is required!" };
    }

    // Supplier JWT may only set supplierId; role is optional.
    if (role != null && role !== "SUPPLIER") {
      await t.rollback();
      return { success: false, error: "Unauthorized!" };
    }

    if (!product_id) {
      await t.rollback();
      return { success: false, error: "Product ID is required!" };
    }

    const { title, description, brand, category_id: bodyCategoryId } = req.body;
    const categoryId = bodyCategoryId ?? req.body.categoryId;

    let variants = req.body.variants;
    if (typeof variants === "string") {
      try {
        variants = JSON.parse(variants);
      } catch {
        variants = [];
      }
    }
    if (!Array.isArray(variants)) {
      variants = [];
    }

    const mediaValidation = validateProductMediaFiles(req.files || {});
    if (!mediaValidation.valid) {
      await t.rollback();
      return {
        success: false,
        error: mediaValidation.error,
      };
    }

    const product = await Product.findByPk(product_id, { transaction: t });

    if (!product) {
      await t.rollback();
      return { success: false, error: "Product not found!" };
    }

    if (product.supplier_id !== supplier_id) {
      await t.rollback();
      return { success: false, error: "Unauthorized!" };
    }

    if (categoryId != null && categoryId !== "") {
      const category = await Category.findOne({
        where: { id: categoryId, is_active: true },
        transaction: t,
      });
      if (!category) {
        await t.rollback();
        return {
          success: false,
          error:
            "Invalid or inactive category. Please choose an active category.",
        };
      }
    }

    const updatePayload = { title, description, brand };
    if (categoryId !== undefined) {
      updatePayload.category_id = categoryId || null;
    }

    const approvalStatus = req.body.approval_status;
    if (approvalStatus === "draft" || approvalStatus === "submitted") {
      updatePayload.approval_status = approvalStatus;
    }

    if (req.body.bulk_price !== undefined) {
      updatePayload.bulk_price = req.body.bulk_price;
      updatePayload.bulk_price_refresh_days = req.body.bulk_price_refresh_days;
      if (req.body.bulk_price !== product.bulk_price) {
        updatePayload.bulk_price_updated_at = new Date();
        updatePayload.bulk_price_last_reminded_at = null;
      }
    }

    const incomingTransferPrice =
      req.body.transfer_price !== undefined
        ? parseOptionalNonNegativeNumber(req.body.transfer_price, "Transfer price")
        : undefined;

    if (req.body.transfer_price !== undefined && incomingTransferPrice === null) {
      throw new Error(
        "Transfer price is required. To change variant price, change transfer price.",
      );
    }

    if (incomingTransferPrice !== undefined) {
      updatePayload.transfer_price = incomingTransferPrice;
    }

    if (req.body.mrp !== undefined) {
      updatePayload.mrp = req.body.mrp;
    }

    if (req.body.gst_rate !== undefined) {
      updatePayload.gst_rate = req.body.gst_rate;
    }

    if (req.body.minimum_order_quantity !== undefined) {
      updatePayload.minimum_order_quantity = req.body.minimum_order_quantity;
    }

    if (req.body.bulk_price_refresh_days !== undefined) {
      updatePayload.bulk_price_refresh_days = req.body.bulk_price_refresh_days;
    }

    await product.update(updatePayload, { transaction: t });

    const effectiveTransferPrice =
      incomingTransferPrice !== undefined
        ? incomingTransferPrice
        : parseOptionalNonNegativeNumber(product.transfer_price, "Transfer price");

    for (const variant of variants) {
      if (!variant?.variant_id) {
        continue;
      }

      const variant_id = variant.variant_id;
      const dimensionCm = normalizeDimensionCm(variant);
      const dimensionValidation = validateDimensionCm(dimensionCm);
      if (!dimensionValidation.isValid) {
        throw new Error(dimensionValidation.error);
      }

      const bodyDim = variant.dimension_cm;
      const bodyAttributes = variant.attributes;
      const hasDim =
        bodyDim &&
        typeof bodyDim === "object" &&
        !Array.isArray(bodyDim) &&
        (Number(bodyDim.height) ||
          Number(bodyDim.width) ||
          Number(bodyDim.length));

      let mergedAttributes = bodyAttributes;
      if (hasDim) {
        const existing = await ProductVariant.findOne({
          where: { variant_id, product_id },
          transaction: t,
        });
        const prevAttrs =
          existing?.attributes && typeof existing.attributes === "object"
            ? { ...existing.attributes }
            : {};
        if (
          bodyAttributes &&
          typeof bodyAttributes === "object" &&
          !Array.isArray(bodyAttributes)
        ) {
          Object.assign(prevAttrs, bodyAttributes);
        }
        prevAttrs.dimension_cm = bodyDim;
        mergedAttributes = prevAttrs;
      }

      const variantPriceInput =
        variant.price !== undefined ? variant.price : variant.variant_price;
      const variantPriceFromBody =
        variantPriceInput === undefined ||
        variantPriceInput === null ||
        (typeof variantPriceInput === "string" &&
          variantPriceInput.trim() === "")
          ? undefined
          : parseOptionalNonNegativeNumber(variantPriceInput, "Variant price");
      const lockedVariantPrice =
        effectiveTransferPrice !== null
          ? effectiveTransferPrice
          : variantPriceFromBody;

      if (lockedVariantPrice === undefined || lockedVariantPrice === null) {
        throw new Error(
          "Transfer price is required. To change variant price, change transfer price.",
        );
      }

      const updateVariantPayload = {
        sku: variant.sku,
        title: variant.title ?? variant.variant_name,
        price: lockedVariantPrice,
        compare_at_price: variant.compare_at_price,
        cost_price: variant.cost_price,
        inventory_quantity:
          variant.inventory_quantity !== undefined
            ? variant.inventory_quantity
            : variant.variant_stock,
        inventory_management: variant.inventory_management,
        weight_grams: variant.weight_grams,
        option1: variant.option1,
        option2: variant.option2,
        option3: variant.option3,
        shopify_variant_id: variant.shopify_variant_id,
        attributes: mergedAttributes,
        is_active: variant.is_active,
      };

      if (dimensionCm !== undefined) {
        updateVariantPayload.dimension_cm = dimensionCm;
      }

      const cleanPayload = Object.fromEntries(
        Object.entries(updateVariantPayload).filter(
          ([, val]) => val !== undefined,
        ),
      );

      if (Object.keys(cleanPayload).length > 0) {
        await ProductVariant.update(cleanPayload, {
          where: { variant_id, product_id },
          transaction: t,
        });
      }

      if (cleanPayload.inventory_quantity !== undefined) {
        await Inventory.update(
          { available_stock: cleanPayload.inventory_quantity },
          {
            where: { variant_id, product_id },
            transaction: t,
          },
        );
      }
    }

    if (incomingTransferPrice !== undefined && incomingTransferPrice !== null) {
      await ProductVariant.update(
        { price: incomingTransferPrice },
        {
          where: { product_id },
          transaction: t,
        },
      );
    }


   const keepImageIds = parseIdArrayField(req.body.keepImageIds);

if (keepImageIds !== null) {
  const imageWhere = { product_id };

  if (keepImageIds.length > 0) {
    imageWhere.image_id = { [Op.notIn]: keepImageIds };
  }

  await ProductImage.destroy({
    where: imageWhere,
    transaction: t,
  });
} else if (req.body.images_to_delete) {
  let imagesToDelete = req.body.images_to_delete;

  if (typeof imagesToDelete === "string") {
    try {
      imagesToDelete = JSON.parse(imagesToDelete);
    } catch {
      imagesToDelete = [];
    }
  }

  if (Array.isArray(imagesToDelete) && imagesToDelete.length > 0) {
    await ProductImage.destroy({
      where: { image_id: imagesToDelete, product_id },
      transaction: t,
    });
  }
}

// 👉 new images add
if (req.files?.images?.length) {
  const imagesPayload = req.files.images.map((file, index) => ({
    product_id,
    image_url: publicFileUrl(req, file),
    sort_order: index,
  }));

  await ProductImage.bulkCreate(imagesPayload, { transaction: t });
}
    const keepVideoIds = parseIdArrayField(req.body.keepVideoIds);

if (keepVideoIds !== null) {
  const videoWhere = { product_id };

  if (keepVideoIds.length > 0) {
    videoWhere.video_id = { [Op.notIn]: keepVideoIds };
  }

  await ProductVideo.destroy({
    where: videoWhere,
    transaction: t,
  });
} else if (req.body.videos_to_delete) {
  let videosToDelete = req.body.videos_to_delete;

  if (typeof videosToDelete === "string") {
    try {
      videosToDelete = JSON.parse(videosToDelete);
    } catch {
      videosToDelete = [];
    }
  }

  if (Array.isArray(videosToDelete) && videosToDelete.length > 0) {
    await ProductVideo.destroy({
      where: { video_id: videosToDelete, product_id },
      transaction: t,
    });
  }
}

// 👉 new videos add
if (req.files?.videos?.length) {
  const videosPayload = req.files.videos.map((file) => ({
    product_id,
    video_url: publicFileUrl(req, file),
    video_type: "YOUTUBE",
  }));

  await ProductVideo.bulkCreate(videosPayload, { transaction: t });
}


    await t.commit();

    const bulkConfig = await getBulkOrderConfig();
    const refreshDays = bulkConfig?.supplierBulkPriceRefreshDays || null;
    const full = await Product.findByPk(product_id, {
      include: [
        { model: ProductVariant, as: "variants" },
        { model: ProductImage, as: "images" },
      ],
      attributes: {
        include: [
          [
            sequelize.literal(
              `(SELECT COUNT(*) FROM product_images WHERE product_images.product_id = products.product_id)`,
            ),
            "imageCount",
          ],
        ],
      },
    });
    const [productWithRefresh] = attachBulkPriceRefreshMeta(
      full ? [full] : [],
      refreshDays,
    );

    return { success: true, data: productWithRefresh };
  } catch (error) {
    console.error("[v0] Update product error:", error);
    if (!t.finished) {
      await t.rollback();
    }
    return {
      success: false,
      error: error.message || "Failed to update product",
    };
  }
};

export const get_single_product = async (req) => {
  try {
    const bulkConfig = await getBulkOrderConfig();
    const refreshDays = bulkConfig?.supplierBulkPriceRefreshDays || null;

    const supplier_id = req.user.supplierId;
    const role = req.user.role;
    const product_id = req.params.product_id;

    if (!product_id) {
      return { success: false, error: "Product ID is required!" };
    }

    if (!supplier_id) {
      return { success: false, error: "Supplier ID is required!" };
    }

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    const product = await Product.findOne({
      where: { product_id, supplier_id },
      include: [
        {
          model: ProductVariant,
          as: "variants",
        },
        {
          model: ProductImage,
          as: "images",
        },
        {
          model: ProductVideo,
          as: "videos",
        },
      ],
      attributes: {
        include: [
          [
            sequelize.literal(
              `(SELECT COUNT(*) FROM product_images WHERE product_images.product_id = products.product_id)`,
            ),
            "imageCount",
          ],
          [
            sequelize.literal(
              `(SELECT COUNT(*) FROM product_videos WHERE product_videos.product_id = products.product_id)`,
            ),
            "videoCount",
          ],
        ],
      },
    });
    if (product) {
      const [productWithRefresh] = attachBulkPriceRefreshMeta(
        [product],
        refreshDays,
      );
      return { success: true, data: productWithRefresh };
    } else {
      return { success: false, error: "Product not found!" };
    }
  } catch (error) {
    console.error("[v0] Get single product error:", error);
    return {
      success: false,
      error: error.message || "Failed to get single product",
    };
  }
};

export const add_product_variants = async (req) => {
  const t = await sequelize.transaction();
  try {
    const product_id = req.params.product_id;
    const supplierId = req.user?.supplierId;
    const role = req.user?.role;

    if (!supplierId || role !== "SUPPLIER") {
      await t.rollback();
      return { success: false, error: "Unauthorized!" };
    }

    let sku = req.body.sku;
    const title = req.body.title ?? req.body.variant_name;
    const price =
      req.body.price !== undefined ? req.body.price : req.body.variant_price;
    const inventoryQuantity =
      req.body.inventory_quantity !== undefined
        ? req.body.inventory_quantity
        : req.body.variant_stock;
    const dimensionCm = normalizeDimensionCm(req.body);
    const dimensionValidation = validateDimensionCm(dimensionCm);

    if (!product_id || price === undefined || inventoryQuantity === undefined) {
      await t.rollback();
      return {
        success: false,
        error: "product_id, price, inventory_quantity are required",
      };
    }

    if (dimensionCm === undefined || dimensionCm === null) {
      await t.rollback();
      return { success: false, error: "dimension_cm is required" };
    }

    if (!dimensionValidation.isValid) {
      await t.rollback();
      return { success: false, error: dimensionValidation.error };
    }

    const product = await Product.findOne({
      where: { product_id, supplier_id: supplierId },
      transaction: t,
    });

    if (!product) {
      await t.rollback();
      return { success: false, error: "Product not found!" };
    }

    // Auto-generate SKU if not provided
    if (!sku) {
      const supplier = await Supplier.findByPk(supplierId, {
        attributes: ["name"],
        transaction: t,
      });
      let category = null;
      if (product.category_id) {
        category = await Category.findByPk(product.category_id, {
          attributes: ["name", "slug"],
          transaction: t,
        });
      }
      sku = await generateSku({
        category,
        supplierName: supplier?.name,
        transaction: t,
      });
    }

    const existingSku = await ProductVariant.findOne({
      where: { sku },
      transaction: t,
    });

    if (existingSku) {
      await t.rollback();
      return { success: false, error: `SKU already exists: ${sku}` };
    }

    const data = await ProductVariant.create(
      {
        product_id,
        sku,
        title,
        price,
        compare_at_price: req.body.compare_at_price,
        cost_price: req.body.cost_price,
        inventory_quantity: inventoryQuantity,
        inventory_management: req.body.inventory_management,
        weight_grams: req.body.weight_grams,
        option1: req.body.option1,
        option2: req.body.option2,
        option3: req.body.option3,
        shopify_variant_id: req.body.shopify_variant_id,
        attributes: req.body.attributes || {},
        is_active: req.body.is_active,
        dimension_cm: dimensionCm,
      },
      { transaction: t },
    );

    await Inventory.create(
      {
        product_id,
        variant_id: data.variant_id,
        sku,
        available_stock: inventoryQuantity,
      },
      { transaction: t },
    );

    await t.commit();

    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Product Variant not added!" };
    }
  } catch (error) {
    await t.rollback();
    return { success: false, error: error.message };
  }
};

export const add_product_images = async (req) => {
  try {
    const { variant_id } = req.params;

    if (!variant_id) {
      return { success: false, error: "variant_id is required" };
    }

    if (!req.files || req.files.length === 0) {
      return { success: false, error: "No images uploaded" };
    }

    // Build image records
    const imagesPayload = req.files.map((file, index) => ({
      variant_id,
      image_url: publicFileUrl(req, file),
      sort_order: index,
    }));

    await ProductImage.bulkCreate(imagesPayload);

    return {
      success: true,
      data: imagesPayload,
    };
  } catch (error) {
    console.error(error);
    return { success: false, error: error.message };
  }
};

export const get_gst_details = async (req) => {
  try {
    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "supplier_id is required" };
    }

    const gstAttributes = await getSupplierGstQueryableAttributes();
    const data = await supplier_gst_details.findOne({
      where: { supplier_id: supplierId },
      ...(gstAttributes ? { attributes: gstAttributes } : {}),
      order: [
        ["updated_at", "DESC"],
        ["created_at", "DESC"],
      ],
    });
    if (data) {
      return { success: true, data: normalizeSupplierGstDetails(data) };
    } else {
      return { success: false, msg: "GST Details not found!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

const getSupplierKycSnapshot = async (supplierId) => {
  const gstAttributes = await getSupplierGstQueryableAttributes();
  const [supplier, bankDetails, gstDetailsRecord, kyc] = await Promise.all([
    Supplier.findByPk(supplierId),
    supplier_bank_details.findOne({
      where: { supplier_id: supplierId },
      order: [
        ["updated_at", "DESC"],
        ["created_at", "DESC"],
      ],
    }),
    supplier_gst_details.findOne({
      where: { supplier_id: supplierId },
      ...(gstAttributes ? { attributes: gstAttributes } : {}),
      order: [
        ["updated_at", "DESC"],
        ["created_at", "DESC"],
      ],
    }),
    SupplierKyc.findOne({
      where: { supplier_id: supplierId },
      order: [
        ["updated_at", "DESC"],
        ["created_at", "DESC"],
      ],
    }),
  ]);

  const resolved = resolveSupplierKycStatus({
    supplier,
    bankDetails,
    gstDetails: normalizeSupplierGstDetails(gstDetailsRecord),
    kyc,
  });

  return {
    supplier,
    bankDetails,
    gstDetails: normalizeSupplierGstDetails(gstDetailsRecord),
    kyc,
    resolved,
  };
};

export const get_supplier_kyc_status = async (req) => {
  try {
    const { supplierId, role } = req.user || {};

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "supplier_id is required" };
    }

    const snapshot = await getSupplierKycSnapshot(supplierId);
    if (!snapshot.supplier) {
      return { success: false, error: "Supplier not found!" };
    }

    return {
      success: true,
      data: snapshot.resolved,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const submit_supplier_kyc = async (req) => {
  try {
    const { supplierId, role } = req.user || {};

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "supplier_id is required" };
    }

    const snapshot = await getSupplierKycSnapshot(supplierId);
    if (!snapshot.supplier) {
      return { success: false, error: "Supplier not found!" };
    }

    const persistedStatus = normalizeSupplierPersistedStatus(
      snapshot.kyc?.status,
    );
    const submittedAt = getSupplierKycSubmittedAt(snapshot.kyc);

    if (persistedStatus === "verified") {
      return {
        success: true,
        message: "KYC already verified.",
        data: snapshot.resolved,
      };
    }

    if (persistedStatus === "pending" && submittedAt) {
      return {
        success: true,
        message: "KYC already submitted and pending super admin approval.",
        data: snapshot.resolved,
      };
    }

    const documentsComplete = Object.values(
      snapshot.resolved.completedDocuments || {},
    ).every(Boolean);

    if (!documentsComplete) {
      return {
        success: false,
        error:
          "Please complete personal, bank, and GST details before submitting KYC.",
        data: snapshot.resolved,
      };
    }

    const now = new Date();
    if (!snapshot.kyc) {
      await SupplierKyc.create({
        supplier_id: supplierId,
        status: "pending",
        reason: null,
        submitted_at: now,
      });
    } else {
      snapshot.kyc.status = "pending";
      snapshot.kyc.reason = null;
      snapshot.kyc.submitted_at = now;
      await snapshot.kyc.save();
    }

    snapshot.supplier.account_status = "pending";
    await snapshot.supplier.save();

    const refreshedSnapshot = await getSupplierKycSnapshot(supplierId);
    return {
      success: true,
      message: "KYC submitted successfully for review.",
      data: refreshedSnapshot.resolved,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const create_warehouse = async (req) => {
  try {
    if (!req.user) {
      return { success: false, error: "Unauthorized!" };
    }

    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "supplier_id is required" };
    }

    const {
      name,
      address,
      city,
      state,
      pincode,
      phone_number,
      gst_number,
      email,
    } = req.body;

    if (
      !supplierId ||
      !name ||
      !address ||
      !city ||
      !state ||
      !pincode ||
      !phone_number ||
      !gst_number ||
      !email
    ) {
      // validation for required fields which are necessary for creating warehouse in velocity and local db
      return { success: false, error: "All fields are required!" };
    }

    // payload for velocity warehouse creation
    const warehousePayload = {
      name: name,
      phone_number: phone_number,
      gst_no: "",
      email: email,
      contact_person: phone_number,
      address_attributes: {
        street_address: address,
        zip: pincode,
        city: city,
        state: state,
        country: "India",
      },
    };

    // create warehouse in velocity and get warehouse id
    const getWarehouseId = await createVelocityWarehouse(warehousePayload);

    if (!getWarehouseId.success) {
      return {
        success: false,
        error: "Failed to create warehouse in velocity!",
      };
    }

    // create warehouse in local db
    const data = await Warehouse.create({
      supplier_id: supplierId,
      name,
      address,
      city,
      state,
      pincode,
      warehouse_code: getWarehouseId.warehouse_id,
      country: "India",
    });

    //disable the existing warehouse
    await Warehouse.update(
      { is_active: false },
      {
        where: {
          supplier_id: supplierId,
          warehouse_id: { [Op.ne]: data.warehouse_id },
        },
      },
    );

    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Warehouse not added!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const update_warehouse = async (req) => {
  try {
    const { warehouse_id } = req.params;
    const { name, address, city, state, pincode, phone_number, email } =
      req.body;

    if (!req.user) {
      return { success: false, error: "Unauthorized!" };
    }
    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "supplier_id is required" };
    }

    // payload for velocity warehouse update
    const warehousePayload = {
      name: name,
      phone_number: phone_number,
      gst_no: "",
      email: email,
      contact_person: phone_number,
      address_attributes: {
        street_address: address,
        zip: pincode,
        city: city,
        state: state,
        country: "India",
      },
    };

    const getWarehouseId = await createVelocityWarehouse(warehousePayload);

    if (!getWarehouseId.success) {
      return {
        success: false,
        error: "Failed to update warehouse in velocity!",
      };
    }

    // fetch data updated
    const data = await Warehouse.update(
      {
        name,
        address,
        city,
        state,
        pincode,
        phone_number,
        email,
        warehouse_code: getWarehouseId.warehouse_id,
      },
      { where: { warehouse_id } },
    );

    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Warehouse not updated!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const toggle_warehouse_status = async (req) => {
  try {
    const { warehouse_id } = req.params;
    const { is_active } = req.body;

    if (!req.user) {
      return { success: false, error: "Unauthorized!" };
    }
    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "supplier_id is required" };
    }

    const data = await Warehouse.update(
      { is_active },
      { where: { warehouse_id } },
    );

    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Warehouse status not updated!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const get_warehouse = async (req) => {
  try {
    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "supplier_id is required" };
    }

    const data = await Warehouse.findAll({
      where: { supplier_id: supplierId, is_deleted: false },
    });
    if (data) {
      return { success: true, count: data.length, data: data };
    } else {
      return { success: false, msg: "Warehouse not found!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const delete_warehouse = async (req) => {
  try {
    const { warehouse_id } = req.params;
    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "supplier_id is required" };
    }

    // soft delete
    const data = await Warehouse.update(
      { is_active: false, is_deleted: true },
      { where: { warehouse_id } },
    );
    if (data) {
      return { success: true, count: data.length, data: data };
    } else {
      return { success: false, msg: "Warehouse not deleted!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const create_inventory = async (req) => {
  try {
    const { sku, warehouse_id, available_stock, reserved_stock } = req.body;
    const data = await Inventory.create({
      sku,
      warehouse_id,
      available_stock,
      reserved_stock,
    });
    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Inventory not added!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const update_inventory_stock = async (req) => {
  const t = await sequelize.transaction();
  console.log("transaction", req.body);
  try {
    const { sku } = req.params;
    const { quantity, action } = req.body;
    const { supplierId, role } = req.user;

    if (!sku) throw new Error("SKU is required");
    if (!supplierId) throw new Error("supplier_id is required");
    if (role !== "SUPPLIER") throw new Error("Unauthorized!");
    if (!quantity || quantity <= 0) throw new Error("Quantity must be > 0");
    if (!["add", "deduct"].includes(action)) throw new Error("Invalid action");

    const inventory = await Inventory.findOne({
      where: { sku },
      transaction: t,
      lock: t.LOCK.UPDATE, // 🔒 prevents race conditions
    });

    if (!inventory) throw new Error("Inventory not found");

    const variant = await ProductVariant.findOne({
      where: { sku: inventory.sku },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!variant) throw new Error("Variant not found");

    if (action === "deduct" && inventory.available_stock < quantity) {
      throw new Error("Not enough stock!");
    }

    if (action === "add") {
      inventory.available_stock += quantity;
      variant.inventory_quantity += quantity;
    } else {
      inventory.available_stock -= quantity;
      variant.inventory_quantity -= quantity;
    }

    await inventory.save({ transaction: t });
    await variant.save({ transaction: t });

    await t.commit();

    return { success: true, msg: "Inventory updated successfully!" };
  } catch (error) {
    if (!t.finished) {
      await t.rollback();
    }

    return { success: false, error: error.message };
  }
};

export const get_inventory = async (req) => {
  try {
    const { sku } = req.params;
    const data = await Inventory.findAll({ where: { sku } });
    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Inventory not found!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const delete_inventory = async (req) => {
  try {
    const { sku } = req.params;
    // soft delete
    const data = await Inventory.update(
      { is_active: false },
      { where: { sku } },
    );
    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Inventory not deleted!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const get_inventory_by_filter = async (req) => {
  try {
    const { filter } = req.query;
    console.log(filter);
    //in-stock(> 0)
    //out-of-stock(= 0)
    //Inactive(is_active = false)
    //All
    //search sku
    //low stock(< 10)
    const filterData = {
      is_active: true,
    };
    if (filter === "in-stock") {
      filterData.available_stock = { [Op.gt]: 0 };
    } else if (filter === "out-of-stock") {
      filterData.available_stock = { [Op.eq]: 0 };
    } else if (filter === "inactive") {
      filterData.is_active = false;
    } else if (filter === "all") {
      filterData.is_active = true;
    }

    if (req.query.search) {
      filterData.sku = { [Op.like]: `%${req.query.search}%` };
    }
    if (req.query.low_stock) {
      filterData.available_stock = { [Op.lt]: 10 };
    }
    console.log(filterData);
    const data = await Inventory.findAll({ where: filterData });
    if (data) {
      return { success: true, data: data };
    } else {
      return { success: false, msg: "Inventory not found!" };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const updatePersonalDetails = async (req) => {
  try {
    const { supplierId, role } = req.user;
    const { phoneNumber, storeName, storeEmail } = req.body;
    const normalizedPhone = String(phoneNumber || "")
      .replace(/\D/g, "")
      .slice(0, 10);
    const normalizedStoreName = String(storeName || "").trim();
    const normalizedStoreEmail = String(storeEmail || "")
      .trim()
      .toLowerCase();

    if (role === "SUPPLIER" && supplierId) {
      const supplier = await Supplier.findOne({
        where: { supplier_id: supplierId },
      });

      if (!supplier) {
        return { success: false, msg: "Supplier not found!" };
      }

      if (!normalizedStoreName) {
        return { success: false, error: "Store name is required" };
      }

      if (normalizedPhone.length !== 10) {
        return { success: false, error: "Valid 10-digit phone number is required" };
      }

      const currentSupplierEmail = String(supplier.email || "")
        .trim()
        .toLowerCase();
      const nextStoreEmail = normalizedStoreEmail || currentSupplierEmail;

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(nextStoreEmail)) {
        return { success: false, error: "Invalid store email format" };
      }

      if (nextStoreEmail !== currentSupplierEmail) {
        return { success: false, error: "Email cannot be changed" };
      }

      if (normalizedPhone !== String(supplier.number || "")) {
        const existingSupplierByPhone = await Supplier.findOne({
          where: {
            number: normalizedPhone,
            supplier_id: { [Op.ne]: supplierId },
          },
        });

        if (existingSupplierByPhone) {
          return { success: false, error: "Phone number already in use" };
        }
      }

      const linkedUser = await User.findOne({
        where: {
          role: "SUPPLIER",
          email: supplier.email,
        },
      });

      supplier.number = normalizedPhone;
      supplier.name = normalizedStoreName;
      supplier.email = currentSupplierEmail;

      const updatedSupplier = await supplier.save();

      if (linkedUser) {
        linkedUser.name = normalizedStoreName;
        linkedUser.email = currentSupplierEmail;
        await linkedUser.save();
      }

      return { success: true, data: updatedSupplier };
    }

    return { success: false, error: "Not a supplier" };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

//bank details
export const get_bank_account_details = async (req) => {
  try {
    const { supplierId, role } = req.user;
    if (role !== "SUPPLIER") {
      return { success: false, error: "Not a supplier" };
    }

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required" };
    }
    const bankDetails = await supplier_bank_details.findOne({
      where: { supplier_id: supplierId },
    });
    if (!bankDetails) {
      return { success: false, msg: "Bank details not found!" };
    }
    return { success: true, data: bankDetails };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const update_bank_details = async (req) => {
  try {
    const { supplierId, role } = req.user;

    // for supplier only
    if (role !== "SUPPLIER") {
      return { success: false, error: "Not a supplier" };
    }

    const { accountNumber, ifsc, holderName } = req.body;

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required" };
    }
    const bankDetails = await supplier_bank_details.findOne({
      where: { supplier_id: supplierId },
    });
    if (!bankDetails) {
      return { success: false, msg: "Bank details not found!" };
    }
    bankDetails.account_number = accountNumber;
    bankDetails.ifsc_code = ifsc;
    bankDetails.account_holder_name = holderName;
    await bankDetails.save();

    return { success: true, data: bankDetails };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const bilti_upload = async (req) => {
  try {
    const { supplierId, role } = req.user;

    const { bilti_number, order_id } = req.body;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!order_id) {
      return { success: false, error: "Order ID is required!" };
    }

    if (!bilti_number) {
      return { success: false, error: "Bilti number is required!" };
    }

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required!" };
    }

    const biltiImages = Array.isArray(req.files) ? req.files : [];

    if (!biltiImages.length) {
      return { success: false, error: "At least one bilti image is required!" };
    }

    const bulkOrder = await Order.findOne({
      where: {
        order_id,
        supplier_id: supplierId,
        order_type: "BULK",
        payment_status: "VERIFIED",
      },
    });

    if (!bulkOrder) {
      return {
        success: false,
        error:
          "Verified bulk order not found for this supplier. Upload is allowed only after super admin approval.",
      };
    }

    const reviewedBilti = await SupplierBilti.findOne({
      where: {
        supplier_id: supplierId,
        order_id,
        status: {
          [Op.ne]: "pending",
        },
      },
    });

    if (reviewedBilti) {
      return {
        success: false,
        error:
          "Bilti already reviewed for this order. Re-upload is not allowed.",
      };
    }

    const biltiImagesUrls = biltiImages.map((file) => publicFileUrl(req, file));

    const biltiPayload = {
      supplier_id: supplierId,
      order_id,
      bilti_number,
      biltiImages: biltiImagesUrls,
      status: "pending",
    };

    const data = await SupplierBilti.create({
      supplier_id: biltiPayload.supplier_id,
      order_id: biltiPayload.order_id,
      bilti_number: biltiPayload.bilti_number,
      bilti_image_url: JSON.stringify(biltiPayload.biltiImages),
      status: biltiPayload.status,
    });

    return {
      success: true,
      data: {
        ...data.toJSON(),
        bilti_images: biltiPayload.biltiImages,
        bilti_image_url: biltiPayload.biltiImages,
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const get_all_orders_for_supplier = async (req) => {
  try {
    const { supplierId, role } = req.user;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required!" };
    }

    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
    const offset = (page - 1) * limit;
    const { sku, status, sla_status: slaFilter } = req.query;

    // SLA constants (in hours)
    const SLA_DEADLINE_HOURS = 24;
    const SLA_AT_RISK_HOURS = 18;

    // Compute SLA status for a given order
    const computeSlaStatus = (order) => {
      // SLA only applies to pending orders
      if (order.status !== "Pending") {
        return null;
      }
      const createdAt = new Date(order.created_at || order.createdAt);
      const now = new Date();
      const hoursElapsed = (now - createdAt) / (1000 * 60 * 60);
      if (hoursElapsed > SLA_DEADLINE_HOURS) return "breached";
      if (hoursElapsed > SLA_AT_RISK_HOURS) return "at_risk";
      return "on_track";
    };

    // Only show orders that the dropshipper has confirmed (not Pending)
    const where = {
      supplier_id: supplierId,
      dropshipper_order_status: { [Op.ne]: "Pending" },
    };

    // Server-side status filter (supports comma-separated values)
    if (status) {
      const statuses = status.split(',').map(s => s.trim()).filter(Boolean);
      if (statuses.length === 1) {
        where.status = statuses[0];
      } else if (statuses.length > 1) {
        where.status = { [Op.in]: statuses };
      }
    }

    // SLA filter: restrict to pending orders within specific SLA windows
    if (slaFilter && ["breached", "at_risk", "on_track"].includes(slaFilter)) {
      // SLA only applies to pending orders
      where.status = "Pending";
      const now = new Date();
      if (slaFilter === "breached") {
        // created_at < now - 24h
        where.created_at = { [Op.lt]: new Date(now - SLA_DEADLINE_HOURS * 60 * 60 * 1000) };
      } else if (slaFilter === "at_risk") {
        // created_at between now-24h and now-18h
        where.created_at = {
          [Op.between]: [
            new Date(now - SLA_DEADLINE_HOURS * 60 * 60 * 1000),
            new Date(now - SLA_AT_RISK_HOURS * 60 * 60 * 1000),
          ],
        };
      } else if (slaFilter === "on_track") {
        // created_at > now - 18h
        where.created_at = { [Op.gt]: new Date(now - SLA_AT_RISK_HOURS * 60 * 60 * 1000) };
      }
    }

    // Server-side SKU search (searches inside items_json JSONB)
    if (sku && sku.trim()) {
      const safeSku = sku.trim().replace(/%/g, '\\%').replace(/_/g, '\\_');
      where[Op.and] = [
        ...(where[Op.and] || []),
        sequelize.where(
          sequelize.literal(`(SELECT string_agg(elem->>'sku', ',') FROM jsonb_array_elements("items_json") elem)`),
          { [Op.iLike]: `%${safeSku}%` }
        )
      ];
    }

    const count = Number(await ShopifyOrder.count({ where })) || 0;
    const rows = await ShopifyOrder.findAll({
      where,
      order: [["created_at", "DESC"]],
      limit,
      offset,
    });

    // Attach computed sla_status to each order
    const data = rows.map((row) => {
      const plain = row.toJSON ? row.toJSON() : row;
      plain.sla_status = computeSlaStatus(plain);
      return plain;
    });

    return {
      success: true,
      data,
      pagination: {
        page,
        limit,
        totalItems: count,
        totalPages: Math.ceil(count / limit),
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// Valid supplier-side status transitions (uses `status` column values)
const SUPPLIER_STATUS_TRANSITIONS = {
  Pending: ["Dispatched"], // supplier dispatches the order
  pending_supplier: ["Dispatched"], // orders from Shopify webhooks start with this status
  Dispatched: ["In_Transit"], // handed to courier
  In_Transit: ["Delivered"], // delivered to customer
};

// Mirror supplier status → dropshipper_order_status
const SUPPLIER_TO_DROPSHIPPER_STATUS = {
  Dispatched: "Shipped",
  In_Transit: "In_Transit",
  Delivered: "Closed",
  Cancelled: "Cancelled",
  Refunded: "Refunded",
  Hold: "Hold",
};

// Mirror supplier status -> bulk order_status in `orders` table (for analytics)
const SUPPLIER_TO_BULK_ORDER_STATUS = {
  Dispatched: "SHIPPED",
  In_Transit: "OUT_FOR_DELIVERY",
  Delivered: "Delivered",
  Cancelled: "CANCELLED",
};

/**
 * Create ledger entries when an order is manually marked as Delivered.
 * Distributes: Supplier gets TP, Dropshipper gets Margin, Platform gets C+P.
 */
async function createDeliveryLedgerForOrder(order) {
  // Check if ledger entries already exist for this order (any type)
  const existing = await LedgerEntry.findOne({
    where: { reference_id: order.order_id },
  });
  if (existing) return; // Already processed

  const totalPrice = Number(order.total_price) || 0;
  let supplierPayout = Number(order.supplier_payout) || 0;
  let platformMargin = Number(order.platform_margin) || 0;

  // If supplier_payout/platform_margin not set, try cost_price or items_json on the order
  if (!supplierPayout) {
    // cost_price on the order = sum of supplier cost
    if (order.cost_price) {
      supplierPayout = Number(order.cost_price);
      platformMargin = Math.max(totalPrice - supplierPayout, 0);
      // Platform gets a % of supplier cost
      const config = await getPlatformFeeConfig();
      const pFee = config.fixedPlatformFee
        ? config.fixedPlatformFee
        : Math.round(supplierPayout * (config.platformFeePct / 100) * 100) /
          100;
      platformMargin = pFee;
    } else if (order.items_json && Array.isArray(order.items_json)) {
      // Fallback: compute from items_json stored on order
      const config = await getPlatformFeeConfig();
      for (const item of order.items_json) {
        const tp = Number(item.costPrice) || 0;
        const pFee =
          config.fixedPlatformFee ||
          Math.round(tp * (config.platformFeePct / 100) * 100) / 100;
        supplierPayout += tp * (item.quantity || 1);
        platformMargin += pFee * (item.quantity || 1);
      }
    } else {
      // Last resort: lookup from product_variants via order items
      const items = await ShopifyOrderItem.findAll({
        where: { order_id: order.order_id },
      });
      const config = await getPlatformFeeConfig();
      for (const item of items) {
        if (item.sku) {
          const variant = await ProductVariant.findOne({
            where: { sku: item.sku },
            attributes: ["price"],
          });
          if (variant) {
            const tp = Number(variant.price) || 0;
            const pFee =
              config.fixedPlatformFee ||
              Math.round(tp * (config.platformFeePct / 100) * 100) / 100;
            supplierPayout += tp * (item.quantity || 1);
            platformMargin += pFee * (item.quantity || 1);
          }
        }
      }
    }

    // Update order with computed values
    order.supplier_payout = supplierPayout;
    order.platform_margin = platformMargin;
  }

  // Use stored dropshipper_margin if available, otherwise compute from remaining
  const dropshipperMargin = Number(order.dropshipper_margin) || Math.max(
    totalPrice - supplierPayout - platformMargin,
    0,
  );

  // Platform earns (Courier Charge + Platform Fee)
  if (platformMargin > 0) {
    await LedgerEntry.create({
      reference_type: "commission",
      reference_id: order.order_id,
      entity_type: "platform",
      entity_id: null,
      transaction_type: "credit",
      amount: platformMargin,
      description: `Platform margin for order ${order.shopify_order_name}`,
    });
  }

  // Supplier gets Transfer Price
  if (supplierPayout > 0) {
    await LedgerEntry.create({
      reference_type: "order",
      reference_id: order.order_id,
      entity_type: "supplier",
      entity_id: order.supplier_id,
      transaction_type: "credit",
      amount: supplierPayout,
      description: `Supplier payout for order ${order.shopify_order_name}`,
    });
  }

  // Dropshipper gets Margin
  if (dropshipperMargin > 0) {
    await LedgerEntry.create({
      reference_type: "order",
      reference_id: order.order_id,
      entity_type: "reseller",
      entity_id: order.dropshipper_id,
      transaction_type: "credit",
      amount: dropshipperMargin,
      description: `Dropshipper margin for order ${order.shopify_order_name}`,
    });
  }
}

export const update_order_status = async (req) => {
  try {
    const { supplierId, role } = req.user;
    const { orderId } = req.params;
    const { status } = req.body;

    if (role !== "SUPPLIER") {
      return { success: false, error: "Unauthorized!" };
    }

    if (!supplierId) {
      return { success: false, error: "Supplier ID is required!" };
    }

    if (!status) {
      return { success: false, error: "Status is required!" };
    }

    const order = await ShopifyOrder.findOne({
      where: { order_id: orderId, supplier_id: supplierId },
    });

    if (!order) {
      return { success: false, error: "Order not found!" };
    }

    const allowedNext = SUPPLIER_STATUS_TRANSITIONS[order.status];
    // Cancel/Refund can happen from any non-terminal state
    const terminalStatuses = ["Delivered", "Cancelled", "Refunded"];
    const isCancelOrRefund = ["Cancelled", "Refunded", "Hold"].includes(status);

    if (terminalStatuses.includes(order.status)) {
      return {
        success: false,
        error: `Order is already '${order.status}' and cannot be changed`,
      };
    }

    if (!isCancelOrRefund && (!allowedNext || !allowedNext.includes(status))) {
      return {
        success: false,
        error: `Cannot transition from '${order.status}' to '${status}'`,
      };
    }

    order.status = status;

    // Mirror to dropshipper_order_status
    const dropshipperStatus = SUPPLIER_TO_DROPSHIPPER_STATUS[status];
    if (dropshipperStatus) {
      order.dropshipper_order_status = dropshipperStatus;
    }

    if (status === "Dispatched") {
      await applyLateDispatchPenaltyIfEligible(order, {
        dispatchedAt: new Date(),
      });
    }

    // If delivered, create ledger entries for payment distribution
    if (status === "Delivered") {
      await createDeliveryLedgerForOrder(order);
      // Mark COD payment status
      if (order.payment_method === "COD") {
        order.payment_status = "cod_collected";
      } else {
        order.payment_status = "remitted";
      }
    }

    await order.save();

    return {
      success: true,
      message: `Order updated to ${status}`,
      data: order,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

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

    // Keep `orders` table in sync so dropshipper analytics reflects real bulk status.
    const bulkOrder = await Order.findOne({
      where: {
        order_id: orderId,
        supplier_id: supplierId,
        order_type: "BULK",
      },
    });

    if (bulkOrder) {
      const mappedBulkOrderStatus = SUPPLIER_TO_BULK_ORDER_STATUS[status];
      if (mappedBulkOrderStatus) {
        bulkOrder.order_status = mappedBulkOrderStatus;
      }
      await bulkOrder.save();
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
