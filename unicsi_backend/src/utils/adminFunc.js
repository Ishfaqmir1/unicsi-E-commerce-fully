import { Op, fn, col, QueryTypes, literal } from "sequelize";
import {
  Supplier,
  ProductImage,
  ProductVideo,
  Product,
  ProductVariant,
  Warehouse,
  Inventory,
  ProductReviewLog,
  supplier_gst_details,
  supplier_bank_details,
  SupplierKyc,
  Settlement,
  Reseller,
  Order,
  NdrCase,
  LedgerEntry,
  admin_bank_details,
  PlatformSetting,
  DropshipperSourceRequest,
  DropshipperKyc,
  reseller_bank_details,
  reseller_gst_details,
  SupportTicket,
  ShopifyStore,
  ShopifyOrder,
  ShopifyOrderItem,
  DropshipperShopifyPrice,
  Notification,
} from "../models/index.js";
import User from "../models/User.js";
import { getWalletBalance, getPlatformFeeConfig } from "../services/paymentService.js";
import {
  hasCompletedBankDetails,
  resolveDropshipperKycStatus,
} from "./dropshipperKyc.js";
import {
  notifyDropshipperKycStatus,
  notifyDropshipperShopifyStoreStatus,
  notifySupplierPickupReminder,
  notifySupplierOrderReassignment,
  notifySupplierOrderCancelledByAdmin,
  notifyDropshipperOrderCancelledByAdmin,
} from "./email.js";

let productSourceRequestColumnExists = undefined;
const SOURCE_REQUEST_TOKEN_REGEX = /\[source_request_id:([0-9a-fA-F-]{36})\]/i;
const SOURCE_REQUEST_TEXT_REGEX = /source\s*request\s*id\s*:\s*([0-9a-fA-F-]{36})/i;

const extractSourceRequestIdFromText = (value) => {
  const text = String(value || "");
  if (!text) return null;

  const tokenMatch = text.match(SOURCE_REQUEST_TOKEN_REGEX);
  if (tokenMatch?.[1]) {
    return String(tokenMatch[1]).trim();
  }

  const labelMatch = text.match(SOURCE_REQUEST_TEXT_REGEX);
  if (labelMatch?.[1]) {
    return String(labelMatch[1]).trim();
  }

  return null;
};

const hasProductSourceRequestColumn = async () => {
  if (productSourceRequestColumnExists !== undefined) {
    return productSourceRequestColumnExists;
  }

  try {
    const tableName = Product.getTableName();
    const table = typeof tableName === "string" ? tableName : tableName.tableName;
    const definition = await Product.sequelize.getQueryInterface().describeTable(table);
    productSourceRequestColumnExists = Boolean(definition?.source_request_id);
  } catch {
    productSourceRequestColumnExists = false;
  }

  return productSourceRequestColumnExists;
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

/** Store variant dimensions as { height, length, width } (cm) in JSONB. */
const toStoredDimensionCm = (dim) => {
  if (dim === undefined || dim === null) return undefined;
  if (typeof dim !== "object" || Array.isArray(dim)) return undefined;
  if ("height" in dim || "length" in dim || "width" in dim) {
    return {
      height: Number(dim.height ?? 0) || 0,
      length: Number(dim.length ?? 0) || 0,
      width: Number(dim.width ?? 0) || 0,
    };
  }
  const h = Number(dim.h ?? dim.height ?? 0) || 0;
  const l = Number(dim.l ?? dim.length ?? 0) || 0;
  const w = Number(dim.w ?? dim.width ?? 0) || 0;
  if (h === 0 && l === 0 && w === 0) return undefined;
  return { height: h, length: l, width: w };
};

export const getPendingStats = async () => {
  try {
    const [awaiting_review, rejected, approved, avgReviewRow] = await Promise.all([
      Product.count({ where: { approval_status: "submitted" } }),
      Product.count({ where: { approval_status: "rejected" } }),
      Product.count({ where: { approval_status: "approved" } }),
      Product.findOne({
        where: {
          approval_status: { [Op.in]: ["approved", "rejected"] },
          [Op.or]: [
            { approved_at: { [Op.not]: null } },
            { rejected_at: { [Op.not]: null } },
          ],
        },
        attributes: [
          [
            fn(
              "AVG",
              literal(
                'EXTRACT(EPOCH FROM (COALESCE("approved_at","rejected_at") - "created_at")) / 3600.0',
              ),
            ),
            "avg_review_time",
          ],
        ],
        raw: true,
      }),
    ]);
    const avgReviewTime = Number(avgReviewRow?.avg_review_time);
    return {
      success: true,
      data: {
        total: awaiting_review + rejected + approved,
        awaiting_review,
        needs_revision: rejected,
        approved,
        avg_review_time: Number.isFinite(avgReviewTime) ? avgReviewTime : 0,
      },
    };
  } catch (error) {
    console.error("Error fetching pending stats:", error);
    return { success: false, message: error.message };
  }
};

const PRODUCT_VARIANT_READ_ATTRIBUTES = [
  "variant_id",
  "product_id",
  "sku",
  "title",
  "price",
  "compare_at_price",
  "cost_price",
  "inventory_quantity",
  "weight_grams",
  "option1",
  "option2",
  "option3",
  "shopify_variant_id",
  "attributes",
  "is_active",
  "dimension_cm",
  "createdAt",
  "updatedAt",
];

const PRODUCT_IMAGE_READ_ATTRIBUTES = [
  "id",
  "product_id",
  "variant_id",
  "image_url",
  "shopify_image_id",
  "alt_text",
  "sort_order",
  "createdAt",
  "updatedAt",
];

const PRODUCT_VIDEO_READ_ATTRIBUTES = [
  "video_id",
  "product_id",
  "video_url",
  "video_type",
];

const SUPPLIER_LIST_ATTRIBUTES = [
  "supplier_id",
  "name",
  "email",
  "number",
  "account_status",
  "createdAt",
  "updatedAt",
];

const SUPPLIER_KYC_LIST_ATTRIBUTES = [
  "supplier_id",
  "name",
  "email",
  "number",
  "account_status",
  "createdAt",
  "updatedAt",
];

const SUPPLIER_GST_KYC_ATTRIBUTE_CANDIDATES = [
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

const SUPPLIER_KYC_STATUS_ATTRIBUTES = [
  "id",
  "supplier_id",
  "reason",
  "status",
  "createdAt",
  "updatedAt",
];

const DROPSHIPPER_KYC_ATTRIBUTES = [
  "user_id",
  "status",
  "rejection_reason",
  "submitted_at",
  "reviewed_at",
  "reviewed_by",
  "createdAt",
  "updatedAt",
];

const DROPSHIPPER_GST_MIN_ATTRIBUTES = [
  "user_id",
  "gst_number",
  "pan_number",
  "gst_image",
  "pan_image",
];

const DROPSHIPPER_GST_FULL_ATTRIBUTES = [
  ...DROPSHIPPER_GST_MIN_ATTRIBUTES,
  "gst_name",
  "gst_validity",
  "createdAt",
  "updatedAt",
];

const DROPSHIPPER_BANK_MIN_ATTRIBUTES = [
  "user_id",
  "account_holder_name",
  "account_number",
  "ifsc_code",
  "bank_detail_proof",
];

const DROPSHIPPER_BANK_FULL_ATTRIBUTES = [
  ...DROPSHIPPER_BANK_MIN_ATTRIBUTES,
  "bank_name",
  "branch_name",
  "createdAt",
  "updatedAt",
];

const MAX_IN_CLAUSE_BATCH = 5000;
const dashboardCacheTtlCandidate = Number.parseInt(
  String(process.env.DASHBOARD_CACHE_TTL_MS || ""),
  10,
);
const DASHBOARD_CACHE_TTL_MS =
  Number.isFinite(dashboardCacheTtlCandidate) && dashboardCacheTtlCandidate > 0
    ? Math.max(5_000, dashboardCacheTtlCandidate)
    : 45_000;
let dashboardStatsCache = {
  value: null,
  expiresAt: 0,
  inFlight: null,
};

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

let supplierGstKycColumnCache = undefined;

const getSupplierGstKycAttributes = async () => {
  if (supplierGstKycColumnCache === undefined) {
    try {
      const tableName = supplier_gst_details.getTableName();
      const table =
        typeof tableName === "string" ? tableName : tableName.tableName;
      const definition = await supplier_gst_details.sequelize
        .getQueryInterface()
        .describeTable(table);
      supplierGstKycColumnCache = new Set(Object.keys(definition || {}));
    } catch {
      supplierGstKycColumnCache = null;
    }
  }

  if (!supplierGstKycColumnCache) {
    return null;
  }

  const attributes = SUPPLIER_GST_KYC_ATTRIBUTE_CANDIDATES.filter((column) =>
    supplierGstKycColumnCache.has(column),
  );
  return attributes.length > 0 ? attributes : null;
};

const normalizeSupplierGstKycRow = (row) => {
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

const chunkArray = (values = [], size = MAX_IN_CLAUSE_BATCH) => {
  if (!Array.isArray(values) || values.length === 0) {
    return [];
  }

  const chunks = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
};

const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  return fallback;
};

const parsePaginationParams = (req, options = {}) => {
  const defaultPage = options.defaultPage ?? 1;
  const defaultLimit = options.defaultLimit ?? 20;
  const maxLimit = options.maxLimit ?? 100;
  const minLimit = options.minLimit ?? 1;

  const rawPage = req?.query?.page;
  const rawLimit = req?.query?.limit;
  const enabled = rawPage !== undefined || rawLimit !== undefined;

  const page = Math.max(parsePositiveInt(rawPage, defaultPage), 1);
  const limit = Math.min(
    maxLimit,
    Math.max(minLimit, parsePositiveInt(rawLimit, defaultLimit)),
  );
  const offset = (page - 1) * limit;

  return {
    enabled,
    page,
    limit,
    offset,
  };
};

const buildPaginationMeta = ({ page, limit, totalItems }) => {
  const safeTotal = Math.max(0, Number(totalItems) || 0);
  const totalPages = Math.max(1, Math.ceil(safeTotal / Math.max(1, limit)));

  return {
    page,
    limit,
    totalItems: safeTotal,
    totalPages,
  };
};

const SUPPORT_TICKET_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SUPPORT_TICKET_STATUSES = new Set([
  "OPEN",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
]);
const SUPPORT_TICKET_PRIORITIES = new Set(["LOW", "MEDIUM", "HIGH"]);

const normalizeSupportTicketStatus = (value) => {
  const normalized = String(value || "").trim().toUpperCase();
  if (!normalized) return "";
  return SUPPORT_TICKET_STATUSES.has(normalized) ? normalized : null;
};

const normalizeSupportTicketPriority = (value) => {
  const normalized = String(value || "").trim().toUpperCase();
  if (!normalized) return "";
  return SUPPORT_TICKET_PRIORITIES.has(normalized) ? normalized : null;
};

const mapSupportTicketForAdmin = (ticket) => {
  const plain = toPlainRow(ticket);
  return {
    ...plain,
    supplierName: plain?.supplier?.name ?? null,
    supplierEmail: plain?.supplier?.email ?? null,
    supplierPhone: plain?.supplier?.number ?? null,
  };
};

const supportTicketWhereByReference = (ticketReference) => {
  const reference = String(ticketReference || "").trim();
  if (!reference) return null;

  if (SUPPORT_TICKET_UUID_REGEX.test(reference)) {
    return { ticket_id: reference };
  }

  return { ticket_number: reference };
};

const groupRowsByProductId = (rows = []) => {
  const grouped = new Map();

  for (const row of rows) {
    const productId = row?.product_id;
    if (!productId) continue;

    const existing = grouped.get(productId);
    if (existing) {
      existing.push(row);
    } else {
      grouped.set(productId, [row]);
    }
  }

  return grouped;
};

const hydrateProductRowsForRead = async (productRows = []) => {
  const products = productRows.map((row) => {
    const plain = toPlainRow(row);
    return {
      ...plain,
      variants: Array.isArray(plain?.variants) ? plain.variants : [],
      images: Array.isArray(plain?.images) ? plain.images : [],
      videos: Array.isArray(plain?.videos) ? plain.videos : [],
    };
  });

  if (products.length === 0) {
    return [];
  }

  const productIds = Array.from(
    new Set(products.map((product) => product?.product_id).filter(Boolean)),
  );

  if (productIds.length === 0) {
    return products;
  }

  const [variants, images, videos] = await Promise.all([
    ProductVariant.findAll({
      where: { product_id: { [Op.in]: productIds } },
      attributes: PRODUCT_VARIANT_READ_ATTRIBUTES,
      order: [["createdAt", "ASC"]],
      raw: true,
    }),
    ProductImage.findAll({
      where: { product_id: { [Op.in]: productIds } },
      attributes: PRODUCT_IMAGE_READ_ATTRIBUTES,
      order: [["sort_order", "ASC"], ["createdAt", "ASC"]],
      raw: true,
    }),
    ProductVideo.findAll({
      where: { product_id: { [Op.in]: productIds } },
      attributes: PRODUCT_VIDEO_READ_ATTRIBUTES,
      raw: true,
    }),
  ]);

  const variantsByProductId = groupRowsByProductId(variants);
  const imagesByProductId = groupRowsByProductId(images);
  const videosByProductId = groupRowsByProductId(videos);

  return products.map((product) => ({
    ...product,
    variants: variantsByProductId.get(product.product_id) || [],
    images: imagesByProductId.get(product.product_id) || [],
    videos: videosByProductId.get(product.product_id) || [],
  }));
};

export const getPendingProducts = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query?.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query?.limit) || 20, 1), 100);
    const offset = (page - 1) * limit;
    const rawStatus = String(req.query?.status || "")
      .trim()
      .toLowerCase();
    const status =
      rawStatus === "under_review"
        ? "submitted"
        : rawStatus;
    const search = String(req.query?.search || "").trim();

    const where = {};
    if (!status || status === "submitted") {
      where.approval_status = "submitted";
    } else if (status === "approved" || status === "rejected") {
      where.approval_status = status;
    } else if (status === "all") {
      where.approval_status = { [Op.in]: ["submitted", "approved", "rejected"] };
    } else {
      where.approval_status = "submitted";
    }

    if (search) {
      const like = `%${search}%`;
      where[Op.or] = [
        { title: { [Op.iLike]: like } },
        { brand: { [Op.iLike]: like } },
        { product_id: { [Op.iLike]: like } },
        { "$supplier.name$": { [Op.iLike]: like } },
        { "$supplier.email$": { [Op.iLike]: like } },
      ];
    }

    const supplierInclude = [
      {
        model: Supplier,
        as: "supplier",
        attributes: ["supplier_id", "name", "email"],
      },
    ];

    const [count, rows] = await Promise.all([
      Product.count({
        where,
        include: supplierInclude,
        distinct: true,
        col: "product_id",
      }),
      Product.findAll({
        where,
        include: supplierInclude,
        order: [["createdAt", "DESC"]],
        limit,
        offset,
      }),
    ]);

    const plain = await hydrateProductRowsForRead(rows);
    return {
      success: true,
      message: "Pending products fetched successfully",
      count,
      data: plain,
      pagination: {
        page,
        limit,
        totalItems: count,
        totalPages: Math.ceil(count / limit),
      },
    };
  } catch (error) {
    console.error("Error fetching pending products:", error);
    return {
      success: false,
      message: error.message,
    };
  }
};

export const getProductById = async (req) => {
  const productId = req.params.product_id;
  try {
    const product = await Product.findOne({
      where: {
        product_id: productId,
      },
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
    });
    return { success: true, data: product };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const approveProduct = async (req) => {
  try {
    const { product_id } = req.params;
    const sourceRequestColumnPresent = await hasProductSourceRequestColumn();
    const result = await Product.sequelize.transaction(async (transaction) => {
      const product = await Product.findByPk(product_id, {
        transaction,
        lock: true,
      });

      if (!product) {
        return {
          success: false,
          message: "Product not found",
        };
      }

      if (product.approval_status !== "submitted") {
        return {
          success: false,
          message: "Product is not pending approval",
        };
      }

      const toNonNegativeFinite = (value) => {
        if (value === null || value === undefined || value === "") return null;
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || numeric < 0) return null;
        return numeric;
      };

      const transferPrice = toNonNegativeFinite(product.transfer_price);
      const defaultShippingCharge = toNonNegativeFinite(
        product.default_shipping_charge,
      );
      const platformFee = toNonNegativeFinite(product.platform_fee);
      const rtoEnabled =
        typeof product.rto_enabled === "boolean" ? product.rto_enabled : null;
      const rtoAmount = toNonNegativeFinite(product.rto_amount);

      const missingFields = [];
      if (transferPrice === null) missingFields.push("transfer_price");
      if (defaultShippingCharge === null)
        missingFields.push("default_shipping_charge");
      if (platformFee === null) missingFields.push("platform_fee");
      if (rtoEnabled === null) missingFields.push("rto_enabled");
      if (rtoEnabled === true && (rtoAmount === null || rtoAmount <= 0)) {
        missingFields.push("rto_amount");
      }

      if (missingFields.length > 0) {
        return {
          success: false,
          message: `Please configure mandatory approval pricing fields before approval: ${missingFields.join(", ")}`,
        };
      }

      const basePrice =
        Math.round((transferPrice + defaultShippingCharge + platformFee) * 100) /
        100;

      const sourceRequestId = sourceRequestColumnPresent
        ? product.source_request_id || null
        : extractSourceRequestIdFromText(product.description);

      if (sourceRequestId) {
        let approvedCountBefore = 0;

        if (sourceRequestColumnPresent) {
          approvedCountBefore = await Product.count({
            where: {
              source_request_id: sourceRequestId,
              approval_status: "approved",
              product_id: { [Op.ne]: product.product_id },
            },
            transaction,
          });
        } else {
          const approvedProducts = await Product.findAll({
            where: {
              approval_status: "approved",
              product_id: { [Op.ne]: product.product_id },
            },
            attributes: ["description"],
            raw: true,
            transaction,
          });

          approvedCountBefore = approvedProducts.filter((approvedProduct) => {
            const mappedId = extractSourceRequestIdFromText(
              approvedProduct?.description,
            );
            return (
              mappedId &&
              String(mappedId).toLowerCase() ===
                String(sourceRequestId).toLowerCase()
            );
          }).length;
        }

        if (approvedCountBefore > 0) {
          await DropshipperSourceRequest.update(
            { status: "FULFILLED" },
            { where: { request_id: sourceRequestId }, transaction },
          );

          return {
            success: false,
            message:
              "This product requirement is already fulfilled by another approved supplier.",
          };
        }
      }

      await product.update(
        {
          base_price: basePrice,
          rto_amount: rtoEnabled === true ? rtoAmount : 0,
          approval_status: "approved",
          lifecycle_status: "active",
          approved_by: req.user?.userId ?? req.user?.id ?? null,
          approved_at: new Date(),
          rejection_reason: null,
          rejected_at: null,
        },
        { transaction },
      );

      if (sourceRequestId) {
        await DropshipperSourceRequest.update(
          { status: "FULFILLED" },
          { where: { request_id: sourceRequestId }, transaction },
        );
      }

      return {
        success: true,
        data: product,
      };
    });

    return result;
  } catch (error) {
    return {
      success: false,
      error: error.message,
    };
  }
};

export const rejectProduct = async (req) => {
  try {
    const { product_id } = req.params;
    const { rejection_reason } = req.body || {};

    const result = await Product.sequelize.transaction(async (transaction) => {
      const product = await Product.findByPk(product_id, {
        transaction,
        lock: true,
      });

      if (!product) {
        return {
          success: false,
          message: "Product not found",
        };
      }

      await product.update(
        {
          approval_status: "rejected",
          lifecycle_status: "inactive",
          rejection_reason: rejection_reason || null,
          rejected_at: new Date(),
        },
        { transaction },
      );
      return { success: true, data: product };
    });

    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
};

const numOrNull = (v) => {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const finiteOrNull = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const parseBooleanInput = (value) => {
  if (value === undefined) return undefined;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1" || normalized === "yes")
      return true;
    if (normalized === "false" || normalized === "0" || normalized === "no")
      return false;
  }
  return null;
};

export const updateProduct = async (req) => {
  try {
    const {
      product_id,
      title,
      description,
      brand,
      variants,
      bulk_price,
      transfer_price,
      mrp,
      rvp_enabled,
      rto_enabled,
      rto_amount,
      default_shipping_charge,
      platform_fee,
    } = req.body;

    if (!product_id) {
      return { success: false, error: "Product ID is required" };
    }

    const product = await Product.findByPk(product_id);
    if (!product) {
      return { success: false, error: "Product not found" };
    }

    const productUpdates = {};
    if (title !== undefined) productUpdates.title = title;
    if (description !== undefined) productUpdates.description = description;
    if (brand !== undefined) productUpdates.brand = brand;
    if (bulk_price !== undefined)
      productUpdates.bulk_price = numOrNull(bulk_price);
    if (transfer_price !== undefined)
      productUpdates.transfer_price = numOrNull(transfer_price);
    if (mrp !== undefined) productUpdates.mrp = numOrNull(mrp);
    const rvpEnabledParsed = parseBooleanInput(rvp_enabled);
    if (rvp_enabled !== undefined && rvpEnabledParsed === null) {
      return { success: false, error: "Invalid rvp_enabled value" };
    }
    if (rvpEnabledParsed !== undefined && rvpEnabledParsed !== null) {
      productUpdates.rvp_enabled = rvpEnabledParsed;
    }

    const rtoEnabledParsed = parseBooleanInput(rto_enabled);
    if (rto_enabled !== undefined && rtoEnabledParsed === null) {
      return { success: false, error: "Invalid rto_enabled value" };
    }
    if (rtoEnabledParsed !== undefined && rtoEnabledParsed !== null) {
      productUpdates.rto_enabled = rtoEnabledParsed;
    }

    const rtoAmountInput = numOrNull(rto_amount);
    if (rto_amount !== undefined && rtoAmountInput === null) {
      return { success: false, error: "rto_amount must be a valid number" };
    }
    if (default_shipping_charge !== undefined) {
      productUpdates.default_shipping_charge = numOrNull(
        default_shipping_charge,
      );
    }
    if (platform_fee !== undefined) {
      productUpdates.platform_fee = numOrNull(platform_fee);
    }

    const currentRtoEnabled =
      typeof product.rto_enabled === "boolean" ? product.rto_enabled : null;
    const resolvedRtoEnabled =
      rtoEnabledParsed !== undefined && rtoEnabledParsed !== null
        ? rtoEnabledParsed
        : currentRtoEnabled;

    if (resolvedRtoEnabled === false) {
      productUpdates.rto_amount = 0;
    } else if (rtoAmountInput !== undefined) {
      if (rtoAmountInput < 0) {
        return { success: false, error: "rto_amount cannot be negative" };
      }
      if (resolvedRtoEnabled === true && rtoAmountInput === 0) {
        return {
          success: false,
          error: "rto_amount must be greater than 0 when rto_enabled is true",
        };
      }
      productUpdates.rto_amount = rtoAmountInput;
    } else if (
      rtoEnabledParsed === true &&
      (finiteOrNull(product.rto_amount) === null ||
        Number(finiteOrNull(product.rto_amount)) <= 0)
    ) {
      return {
        success: false,
        error:
          "rto_amount (> 0) is required when rto_enabled is true",
      };
    }

    // Auto-compute base_price from TP + shipping + platform fee.
    {
      const tpInput = numOrNull(transfer_price);
      const scInput = numOrNull(default_shipping_charge);
      const pfInput = numOrNull(platform_fee);

      const tp = tpInput !== undefined ? tpInput : finiteOrNull(product.transfer_price);
      const sc =
        scInput !== undefined ? scInput : finiteOrNull(product.default_shipping_charge);
      const pf = pfInput !== undefined ? pfInput : finiteOrNull(product.platform_fee);

      if (tp !== null && sc !== null && pf !== null) {
        productUpdates.base_price = Math.round((tp + sc + pf) * 100) / 100;
      } else if (tp !== null && sc === null && pf === null) {
        // Supplier TP should remain the initial base until admin fees are configured.
        productUpdates.base_price = Math.round(tp * 100) / 100;
      }
    }

    if (Object.keys(productUpdates).length > 0) {
      await product.update(productUpdates);
    }

    if (Array.isArray(variants) && variants.length > 0) {
      for (const v of variants) {
        if (!v.variant_id) continue;
        const priceVal =
          v.variant_price !== undefined && v.variant_price !== ""
            ? Number(v.variant_price)
            : v.price !== undefined && v.price !== ""
              ? Number(v.price)
              : undefined;
        const qtyVal =
          v.variant_stock !== undefined
            ? Number(v.variant_stock)
            : v.inventory_quantity !== undefined
              ? Number(v.inventory_quantity)
              : undefined;
        const dimRaw =
          v.dimensions_cm ?? v.dimension_cm ?? normalizeDimensionCm(v);
        const dimStored = toStoredDimensionCm(dimRaw);
        const allowed = {
          sku: v.sku,
          title: v.variant_name ?? v.title,
          price: Number.isFinite(priceVal) ? priceVal : undefined,
          inventory_quantity: Number.isFinite(qtyVal) ? qtyVal : undefined,
          weight_grams: v.weight_grams,
          dimension_cm: dimStored,
          attributes: v.attributes,
          is_active: v.is_active,
        };
        const clean = Object.fromEntries(
          Object.entries(allowed).filter(([, val]) => val !== undefined),
        );
        if (Object.keys(clean).length > 0) {
          await ProductVariant.update(clean, {
            where: { variant_id: v.variant_id, product_id },
          });
        }
      }
    }

    const updated = await Product.findByPk(product_id, {
      include: [
        {
          model: Supplier,
          as: "supplier",
          attributes: ["supplier_id", "name", "email"],
        },
        { model: ProductVariant, as: "variants" },
        { model: ProductImage, as: "images" },
      ],
    });
    return { success: true, data: updated };
  } catch (error) {
    console.error("[v0] Admin update product error:", error);
    return {
      success: false,
      error: error.message || "Failed to update product",
    };
  }
};

export const modifiedProducts = async (req) => {
  try {
    const { product_id, variant_id } = req.params;
    const { variant_price, price, dimensions_cm, dimension_cm, weight_grams } =
      req.body;
    const variant = await ProductVariant.findByPk(variant_id);
    const product = await Product.findByPk(product_id);
    if (!product || !variant) {
      return {
        success: false,
        message: "Product not found",
      };
    }
    // Send back to review (no "modified" in approval_status enum)
    await product.update({
      approval_status: "submitted",
      lifecycle_status: "inactive",
    });
    const updates = {};
    if (price !== undefined || variant_price !== undefined) {
      updates.price = price !== undefined ? price : variant_price;
    }
    if (dimension_cm !== undefined || dimensions_cm !== undefined) {
      updates.dimension_cm =
        dimension_cm !== undefined ? dimension_cm : dimensions_cm;
    }
    if (weight_grams !== undefined) updates.weight_grams = weight_grams;
    if (Object.keys(updates).length > 0) {
      await variant.update(updates);
    }
    return { success: true, data: variant };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const getAdminSupportTickets = async (req) => {
  try {
    const pagination = parsePaginationParams(req, {
      defaultLimit: 5,
      maxLimit: 100,
    });
    const statusFilterRaw = req?.query?.status;
    const priorityFilterRaw = req?.query?.priority;
    const search = String(req?.query?.search || "").trim();

    const statusFilter = normalizeSupportTicketStatus(statusFilterRaw);
    if (statusFilterRaw !== undefined && statusFilter === null) {
      return {
        success: false,
        error:
          "Invalid status filter. Allowed values: OPEN, IN_PROGRESS, RESOLVED, CLOSED.",
      };
    }

    const priorityFilter = normalizeSupportTicketPriority(priorityFilterRaw);
    if (priorityFilterRaw !== undefined && priorityFilter === null) {
      return {
        success: false,
        error: "Invalid priority filter. Allowed values: LOW, MEDIUM, HIGH.",
      };
    }

    const where = {};
    if (statusFilter) {
      where.status = statusFilter;
    }
    if (priorityFilter) {
      where.priority = priorityFilter;
    }
    if (search) {
      let matchedSupplierIds = [];
      if (search.length >= 3) {
        const supplierMatches = await Supplier.findAll({
          attributes: ["supplier_id"],
          where: {
            [Op.or]: [
              { name: { [Op.iLike]: `%${search}%` } },
              { email: { [Op.iLike]: `%${search}%` } },
            ],
          },
          limit: MAX_IN_CLAUSE_BATCH,
          raw: true,
        });
        matchedSupplierIds = supplierMatches
          .map((row) => row.supplier_id)
          .filter(Boolean);
      }

      const searchConditions = [
        { ticket_number: { [Op.iLike]: `%${search}%` } },
        { subject: { [Op.iLike]: `%${search}%` } },
        { requester_email: { [Op.iLike]: `%${search}%` } },
      ];

      if (matchedSupplierIds.length > 0) {
        searchConditions.push({
          supplier_id: { [Op.in]: matchedSupplierIds },
        });
      }

      where[Op.or] = searchConditions;
    }

    const includeSupplier = [
      {
        model: Supplier,
        as: "supplier",
        attributes: ["supplier_id", "name", "email", "number"],
        required: false,
      },
    ];

    const totalItems = Number(await SupportTicket.count({ where })) || 0;
    const rowsRaw = await SupportTicket.findAll({
      where,
      include: includeSupplier,
      order: [["created_at", "DESC"]],
      limit: pagination.limit,
      offset: pagination.offset,
    });
    const rows = rowsRaw.map(mapSupportTicketForAdmin);

    const statusCountsRaw = await SupportTicket.findAll({
      attributes: ["status", [fn("COUNT", col("ticket_id")), "count"]],
      group: ["status"],
      raw: true,
    });

    const stats = {
      OPEN: 0,
      IN_PROGRESS: 0,
      RESOLVED: 0,
      CLOSED: 0,
      total: 0,
    };

    statusCountsRaw.forEach((row) => {
      const key = String(row.status || "").toUpperCase();
      const count = Number(row.count) || 0;
      if (Object.prototype.hasOwnProperty.call(stats, key)) {
        stats[key] = count;
        stats.total += count;
      }
    });

    const baseResponse = {
      success: true,
      data: rows,
      count: totalItems,
      stats,
    };

    return {
      ...baseResponse,
      pagination: buildPaginationMeta({
        page: pagination.page,
        limit: pagination.limit,
        totalItems,
      }),
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const getAdminSupportTicketById = async (req) => {
  try {
    const where = supportTicketWhereByReference(req?.params?.ticket_id);
    if (!where) {
      return { success: false, error: "Ticket id is required." };
    }

    const ticket = await SupportTicket.findOne({
      where,
      include: [
        {
          model: Supplier,
          as: "supplier",
          attributes: ["supplier_id", "name", "email", "number"],
          required: false,
        },
      ],
    });

    if (!ticket) {
      return { success: false, error: "Support ticket not found." };
    }

    return {
      success: true,
      data: mapSupportTicketForAdmin(ticket),
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const updateAdminSupportTicket = async (req) => {
  try {
    const where = supportTicketWhereByReference(req?.params?.ticket_id);
    if (!where) {
      return { success: false, error: "Ticket id is required." };
    }

    const statusRaw = req?.body?.status;
    const priorityRaw = req?.body?.priority;
    const status = normalizeSupportTicketStatus(statusRaw);
    const priority = normalizeSupportTicketPriority(priorityRaw);

    if (statusRaw !== undefined && status === null) {
      return {
        success: false,
        error:
          "Invalid status value. Allowed values: OPEN, IN_PROGRESS, RESOLVED, CLOSED.",
      };
    }

    if (priorityRaw !== undefined && priority === null) {
      return {
        success: false,
        error: "Invalid priority value. Allowed values: LOW, MEDIUM, HIGH.",
      };
    }

    const hasAdminNotes =
      Object.prototype.hasOwnProperty.call(req?.body || {}, "admin_notes") ||
      Object.prototype.hasOwnProperty.call(req?.body || {}, "adminNotes");

    const adminNotesInput =
      req?.body?.admin_notes !== undefined
        ? req.body.admin_notes
        : req?.body?.adminNotes;

    if (!status && !priority && !hasAdminNotes) {
      return {
        success: false,
        error: "No updatable field provided.",
      };
    }

    const ticket = await SupportTicket.findOne({ where });
    if (!ticket) {
      return { success: false, error: "Support ticket not found." };
    }

    const updates = {};
    if (status) {
      updates.status = status;
      if (status === "RESOLVED") {
        updates.resolved_at = new Date();
        updates.closed_at = null;
      } else if (status === "CLOSED") {
        updates.closed_at = new Date();
        updates.resolved_at = ticket.resolved_at || new Date();
      } else {
        updates.resolved_at = null;
        updates.closed_at = null;
      }
    }

    if (priority) {
      updates.priority = priority;
    }

    if (hasAdminNotes) {
      const normalizedAdminNotes = String(adminNotesInput || "").trim();
      updates.admin_notes = normalizedAdminNotes || null;
    }

    await ticket.update(updates);

    const refreshed = await SupportTicket.findByPk(ticket.ticket_id, {
      include: [
        {
          model: Supplier,
          as: "supplier",
          attributes: ["supplier_id", "name", "email", "number"],
          required: false,
        },
      ],
    });

    return {
      success: true,
      message: "Support ticket updated successfully.",
      data: mapSupportTicketForAdmin(refreshed || ticket),
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const getAllSupplier = async (req) => {
  try {
    const searchText = String(req?.query?.search || "").trim();
    const statusFilter = String(req?.query?.status || "")
      .trim()
      .toLowerCase();
    const onlyVerifiedRaw = String(req?.query?.only_verified ?? "true")
      .trim()
      .toLowerCase();
    const onlyVerified =
      !onlyVerifiedRaw ||
      onlyVerifiedRaw === "true" ||
      onlyVerifiedRaw === "1" ||
      onlyVerifiedRaw === "yes";
    const where = {};
    if (searchText) {
      where[Op.or] = [
        { name: { [Op.iLike]: `%${searchText}%` } },
        { email: { [Op.iLike]: `%${searchText}%` } },
        { number: { [Op.iLike]: `%${searchText}%` } },
      ];
    }
    if (statusFilter) {
      where.account_status = statusFilter;
    }

    const pagination = parsePaginationParams(req, { defaultLimit: 5, maxLimit: 100 });
    const shouldFetchAll = String(req?.query?.all || "")
      .trim()
      .toLowerCase() === "true";

    const suppliers = await Supplier.findAll({
      where,
      attributes: SUPPLIER_LIST_ATTRIBUTES,
      order: [["createdAt", "DESC"]],
      raw: true,
    });

    let filteredSuppliers = suppliers;
    if (onlyVerified) {
      const supplierIds = suppliers
        .map((row) => String(row?.supplier_id || "").trim())
        .filter(Boolean);

      if (supplierIds.length === 0) {
        filteredSuppliers = [];
      } else {
        const latestKycStatusBySupplierId = new Map();

        const supplierIdBatches = chunkArray(supplierIds);
        for (const supplierIdBatch of supplierIdBatches) {
          const kycRows = await SupplierKyc.findAll({
            where: { supplier_id: { [Op.in]: supplierIdBatch } },
            attributes: SUPPLIER_KYC_STATUS_ATTRIBUTES,
            order: [
              ["updatedAt", "DESC"],
              ["createdAt", "DESC"],
            ],
            raw: true,
          });

          for (const row of kycRows) {
            const supplierId = String(row?.supplier_id || "").trim();
            if (!supplierId || latestKycStatusBySupplierId.has(supplierId)) continue;
            latestKycStatusBySupplierId.set(
              supplierId,
              String(row?.status || "").trim().toLowerCase(),
            );
          }
        }

        filteredSuppliers = suppliers.filter((supplier) => {
          const supplierId = String(supplier?.supplier_id || "").trim();
          return latestKycStatusBySupplierId.get(supplierId) === "verified";
        });
      }
    }

    if (shouldFetchAll) {
      return {
        success: true,
        message: "Suppliers fetched successfully",
        count: filteredSuppliers.length,
        data: filteredSuppliers,
      };
    }

    const count = filteredSuppliers.length;
    const rows = filteredSuppliers.slice(
      pagination.offset,
      pagination.offset + pagination.limit,
    );

    return {
      success: true,
      message: "Suppliers fetched successfully",
      count,
      data: rows,
      pagination: buildPaginationMeta({
        page: pagination.page,
        limit: pagination.limit,
        totalItems: count,
      }),
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const blockSupplierByAdmin = async (supplierId) => {
  try {
    if (!supplierId) {
      return { success: false, message: "Supplier id is required" };
    }
    const supplier = await Supplier.findByPk(supplierId);
    if (!supplier) {
      return { success: false, message: "Supplier not found" };
    }
    if (supplier.account_status === "blocked") {
      return { success: false, message: "Supplier is already blocked" };
    }
    await supplier.update({ account_status: "blocked" });
    return {
      success: true,
      message: "Supplier blocked successfully",
      data: supplier,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const deleteSupplierByAdmin = async (supplierId) => {
  try {
    if (!supplierId) {
      return { success: false, message: "Supplier id is required" };
    }
    const supplier = await Supplier.findByPk(supplierId);
    if (!supplier) {
      return { success: false, message: "Supplier not found" };
    }
    await supplier.destroy();
    return { success: true, message: "Supplier deleted successfully" };
  } catch (error) {
    const isFk =
      error.name === "SequelizeForeignKeyConstraintError" ||
      error.parent?.code === "23503";
    return {
      success: false,
      message: isFk
        ? "Cannot delete this supplier while products or other records are linked. Block the account instead."
        : error.message,
    };
  }
};

export const supplierKycVerification = async (req) => {
  try {
    const searchText = String(req?.query?.search || "").trim();
    const where = {};
    if (searchText) {
      where[Op.or] = [
        { name: { [Op.iLike]: `%${searchText}%` } },
        { email: { [Op.iLike]: `%${searchText}%` } },
        { number: { [Op.iLike]: `%${searchText}%` } },
      ];
    }

    const pagination = parsePaginationParams(req, {
      defaultLimit: 5,
      maxLimit: 100,
    });
    const count = await Supplier.count({ where });
    const supplierRows = await Supplier.findAll({
      where,
      attributes: SUPPLIER_KYC_LIST_ATTRIBUTES,
      order: [["createdAt", "DESC"]],
      limit: pagination.limit,
      offset: pagination.offset,
      raw: true,
    });

    const supplierIds = supplierRows
      .map((row) => String(row?.supplier_id || "").trim())
      .filter(Boolean);

    const latestGstBySupplierId = new Map();
    const latestKycBySupplierId = new Map();

    if (supplierIds.length > 0) {
      const supplierGstAttributes = await getSupplierGstKycAttributes();
      const [gstRows, kycRows] = await Promise.all([
        supplier_gst_details.findAll({
          where: { supplier_id: { [Op.in]: supplierIds } },
          ...(supplierGstAttributes ? { attributes: supplierGstAttributes } : {}),
          order: [
            ["updated_at", "DESC"],
            ["created_at", "DESC"],
          ],
          raw: true,
        }),
        SupplierKyc.findAll({
          where: { supplier_id: { [Op.in]: supplierIds } },
          attributes: SUPPLIER_KYC_STATUS_ATTRIBUTES,
          order: [
            ["updatedAt", "DESC"],
            ["createdAt", "DESC"],
          ],
          raw: true,
        }),
      ]);

      for (const row of gstRows) {
        const supplierId = String(row?.supplier_id || "").trim();
        if (!supplierId || latestGstBySupplierId.has(supplierId)) continue;
        latestGstBySupplierId.set(supplierId, normalizeSupplierGstKycRow(row));
      }

      for (const row of kycRows) {
        const supplierId = String(row?.supplier_id || "").trim();
        if (!supplierId || latestKycBySupplierId.has(supplierId)) continue;
        latestKycBySupplierId.set(supplierId, row);
      }
    }

    const rows = supplierRows.map((supplier) => {
      const supplierId = String(supplier?.supplier_id || "").trim();
      return {
        ...supplier,
        gst_details: latestGstBySupplierId.get(supplierId) || null,
        kyc_details: latestKycBySupplierId.get(supplierId) || null,
      };
    });

    return {
      success: true,
      message: "Suppliers fetched successfully",
      count,
      data: rows,
      pagination: buildPaginationMeta({
        page: pagination.page,
        limit: pagination.limit,
        totalItems: count,
      }),
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const verifySupplier = async (req) => {
  try {
    const { supplier_id, status } = req.body;

    // find supplier by id
    const supplier = await Supplier.findByPk(supplier_id);

    if (!supplier) {
      return {
        success: false,
        message: "Supplier not found",
      };
    }

    const kyc = await SupplierKyc.findOne({
      where: {
        supplier_id: supplier_id,
      },
    });

    if (!kyc) {
      return {
        success: false,
        message: "KYC not found",
      };
    }

    kyc.status = "verified";
    await kyc.save();

    supplier.account_status = "active";
    await supplier.save();

    return { success: true, data: supplier };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const rejectSupplierProof = async (req) => {
  try {
    const { supplier_id, rejection_reason, status } = req.body;

    // find supplier by id
    const supplier = await Supplier.findByPk(supplier_id);

    if (!supplier) {
      return {
        success: false,
        message: "Supplier not found",
      };
    }

    supplier.account_status = "suspended";
    await supplier.save();

    const kyc = await SupplierKyc.findOne({
      where: {
        supplier_id: supplier_id,
      },
    });

    if (!kyc) {
      return {
        success: false,
        message: "KYC not found",
      };
    }

    kyc.status = status;
    kyc.reason = rejection_reason;
    await kyc.save();

    return { success: true, data: supplier };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const getLiveProducts = async (req) => {
  try {
    const page = Math.max(parseInt(req.query?.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query?.limit) || 20, 1), 100);
    const offset = (page - 1) * limit;
    const search = String(req.query?.search || "").trim();

    const where = {
      approval_status: "approved",
      lifecycle_status: { [Op.in]: ["active", "paused"] },
    };
    if (search) {
      const like = `%${search}%`;
      where[Op.or] = [
        { title: { [Op.iLike]: like } },
        { brand: { [Op.iLike]: like } },
        { product_id: { [Op.iLike]: like } },
        { "$supplier.name$": { [Op.iLike]: like } },
        { "$supplier.email$": { [Op.iLike]: like } },
      ];
    }

    const supplierInclude = [
      {
        model: Supplier,
        as: "supplier",
        attributes: ["supplier_id", "name", "email"],
      },
    ];

    const [count, rows] = await Promise.all([
      Product.count({
        where,
        include: supplierInclude,
        distinct: true,
        col: "product_id",
      }),
      Product.findAll({
        where,
        include: supplierInclude,
        order: [["createdAt", "DESC"]],
        limit,
        offset,
      }),
    ]);

    const data = await hydrateProductRowsForRead(rows);

    return {
      success: true,
      message: "Products fetched successfully",
      count,
      data,
      pagination: {
        page,
        limit,
        totalItems: count,
        totalPages: Math.ceil(count / limit),
      },
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const updateLiveProductStatus = async (req) => {
  try {
    const { product_id } = req.params;
    const { status } = req.body || {};
    if (!status || !["live", "out_of_stock"].includes(status)) {
      return {
        success: false,
        message: "Invalid status. Use 'live' or 'out_of_stock'",
      };
    }
    const product = await Product.findByPk(product_id);
    if (!product) {
      return { success: false, message: "Product not found" };
    }
    const lifecycle_status = status === "live" ? "active" : "paused";
    await product.update({ lifecycle_status });
    return { success: true, data: product };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const archiveLiveProduct = async (req) => {
  try {
    const { product_id } = req.params;
    const product = await Product.findByPk(product_id);
    if (!product) {
      return { success: false, message: "Product not found" };
    }
    await product.update({
      lifecycle_status: "archived",
      approval_status: product.approval_status,
    });
    return { success: true, data: product };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const getLiveProductsStats = async () => {
  try {
    const liveWhere = {
      approval_status: "approved",
      lifecycle_status: { [Op.in]: ["active", "paused"] },
    };
    const total_active = await Product.count({ where: liveWhere });
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    const new_this_week = await Product.count({
      where: {
        ...liveWhere,
        created_at: { [Op.gte]: oneWeekAgo },
      },
    });

    const [gmvRow = { total_gmv: 0 }] = await Product.sequelize.query(
      `
      SELECT COALESCE(SUM(COALESCE(soi.price, 0) * COALESCE(soi.quantity, 0)), 0) AS total_gmv
      FROM shopify_order_items soi
      INNER JOIN products p ON p.product_id = soi.product_id
      WHERE p.approval_status = 'approved'
        AND p.lifecycle_status IN ('active', 'paused')
      `,
      { type: QueryTypes.SELECT },
    );

    const [soldProductsRow = { sold_products: 0 }] = await Product.sequelize.query(
      `
      SELECT COUNT(DISTINCT soi.product_id)::int AS sold_products
      FROM shopify_order_items soi
      INNER JOIN products p ON p.product_id = soi.product_id
      WHERE p.approval_status = 'approved'
        AND p.lifecycle_status IN ('active', 'paused')
        AND COALESCE(soi.quantity, 0) > 0
      `,
      { type: QueryTypes.SELECT },
    );

    const totalGmv = Number(gmvRow?.total_gmv) || 0;
    const soldProducts = Number(soldProductsRow?.sold_products) || 0;
    const conversionRate =
      total_active > 0 ? (soldProducts / total_active) * 100 : 0;

    return {
      success: true,
      data: {
        total_active: total_active || 0,
        total_gmv: totalGmv,
        conversion_rate: Number.isFinite(conversionRate) ? conversionRate : 0,
        new_this_week: new_this_week || 0,
      },
    };
  } catch (error) {
    console.error("Error fetching live products stats:", error);
    return { success: false, message: error.message };
  }
};

export const getRejectedProducts = async (req) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query.limit, 10) || 20),
    );
    const offset = (page - 1) * limit;
    const search = String(req.query?.search || "").trim();

    const where = { approval_status: "rejected" };
    if (search) {
      const like = `%${search}%`;
      where[Op.or] = [
        { title: { [Op.iLike]: like } },
        { brand: { [Op.iLike]: like } },
        { product_id: { [Op.iLike]: like } },
        { rejection_reason: { [Op.iLike]: like } },
        { "$supplier.name$": { [Op.iLike]: like } },
      ];
    }

    const supplierInclude = [
      {
        model: Supplier,
        as: "supplier",
        attributes: ["supplier_id", "name"],
      },
    ];

    const [count, products] = await Promise.all([
      Product.count({
        where,
        include: supplierInclude,
        distinct: true,
        col: "product_id",
      }),
      Product.findAll({
        where,
        include: supplierInclude,
        limit,
        offset,
        order: [["rejected_at", "DESC"]],
      }),
    ]);

    const enrichedProducts = await hydrateProductRowsForRead(products);

    const data = enrichedProducts.map((plain) => {
      const firstVariant = plain.variants?.[0];
      return {
        id: plain.product_id,
        product_id: plain.product_id,
        supplier_id: plain.supplier_id,
        supplier_name: plain.supplier?.name ?? "",
        name: plain.title ?? "",
        description: plain.description ?? "",
        category: firstVariant?.category ?? plain.category_id ?? "",
        brand: plain.brand ?? "",
        sku: firstVariant?.sku ?? "",
        price:
          parseFloat(firstVariant?.price ?? firstVariant?.variant_price ?? 0) ||
          0,
        images: (plain.images || [])
          .map((img) => img.image_url || img)
          .filter(Boolean),
        rejection_reason: plain.rejection_reason ?? "",
        rejection_details: plain.rejection_reason ?? "",
        rejected_at: plain.rejected_at
          ? new Date(plain.rejected_at).toISOString()
          : "",
        resubmit_count: 0,
        status: "rejected",
      };
    });

    return {
      success: true,
      data,
      total: count,
      pagination: {
        page,
        limit,
        totalItems: count,
        totalPages: Math.ceil(count / limit),
      },
    };
  } catch (error) {
    console.error("Error fetching rejected products:", error);
    return { success: false, message: error.message };
  }
};

export const getRejectedStats = async () => {
  try {
    const reasonExpression = fn(
      "COALESCE",
      fn("NULLIF", fn("TRIM", col("rejection_reason")), ""),
      "No reason provided",
    );

    const groupedReasons = await Product.findAll({
      where: { approval_status: "rejected" },
      attributes: [
        [reasonExpression, "reason"],
        [fn("COUNT", col("product_id")), "count"],
      ],
      group: [reasonExpression],
      raw: true,
    });

    const rejection_reasons = {};
    let total_rejected = 0;

    groupedReasons.forEach((row) => {
      const reason =
        typeof row.reason === "string" && row.reason.trim().length > 0
          ? row.reason
          : "No reason provided";
      const count = Number(row.count) || 0;
      rejection_reasons[reason] = count;
      total_rejected += count;
    });

    const [totalsRow = { total_reviewed: 0 }] = await Product.sequelize.query(
      `
      SELECT COUNT(*)::int AS total_reviewed
      FROM products
      WHERE approval_status IN ('approved', 'rejected')
      `,
      { type: QueryTypes.SELECT },
    );
    const [resubmittedRow = { resubmitted: 0 }] = await Product.sequelize.query(
      `
      SELECT COUNT(DISTINCT p.product_id)::int AS resubmitted
      FROM products p
      INNER JOIN product_review_logs prl
        ON prl.product_id = p.product_id
       AND prl.action = 'rejected'
      WHERE p.approval_status IN ('draft', 'submitted', 'approved')
      `,
      { type: QueryTypes.SELECT },
    );

    const totalReviewed = Number(totalsRow?.total_reviewed) || 0;
    const resubmitted = Number(resubmittedRow?.resubmitted) || 0;
    const rejectionRate =
      totalReviewed > 0 ? (total_rejected / totalReviewed) * 100 : 0;

    return {
      success: true,
      data: {
        total_rejected,
        resubmitted,
        avg_rejection_rate: Number.isFinite(rejectionRate) ? rejectionRate : 0,
        rejection_reasons,
      },
    };
  } catch (error) {
    console.error("Error fetching rejected stats:", error);
    return { success: false, message: error.message };
  }
};

export const deleteOrResubmitRejectedProduct = async (req) => {
  try {
    const { product_id } = req.params;
    const product = await Product.findByPk(product_id);
    if (!product) {
      return { success: false, message: "Product not found" };
    }
    if (product.approval_status !== "rejected") {
      return { success: false, message: "Product is not rejected" };
    }
    await product.update({
      approval_status: "draft",
      lifecycle_status: "inactive",
      rejection_reason: null,
      rejected_at: null,
    });
    return { success: true, data: product };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const createAdminBankDetails = async (req) => {
  try {
    const existing = await admin_bank_details.findOne({
      where: { is_active: true },
    });

    if (existing) {
      return {
        success: false,
        message: "Admin bank details already exist. Use update API.",
      };
    }

    const payload = {
      account_holder_name: req.body.accountHolderName,
      account_number: req.body.accountNumber,
      ifsc_code: req.body.ifscCode,
      bank_name: req.body.bankName,
      upi_id: req.body.upiId,
      qr_code: req.body.qrCode || null,
      is_active: true,
    };

    const created = await admin_bank_details.create(payload);

    return {
      success: true,
      message: "Admin bank details created successfully",
      data: created,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const updateAdminBankDetails = async (req) => {
  try {
    const row = await admin_bank_details.findOne({
      where: { is_active: true },
    });

    if (!row) {
      return { success: false, message: "Admin bank details not found" };
    }

    const updates = {};
    if (req.body.accountHolderName !== undefined) {
      updates.account_holder_name = req.body.accountHolderName;
    }
    if (req.body.accountNumber !== undefined) {
      updates.account_number = req.body.accountNumber;
    }
    if (req.body.ifscCode !== undefined) {
      updates.ifsc_code = req.body.ifscCode;
    }
    if (req.body.bankName !== undefined) {
      updates.bank_name = req.body.bankName;
    }
    if (req.body.upiId !== undefined) {
      updates.upi_id = req.body.upiId;
    }
    if (req.body.qrCode !== undefined) {
      updates.qr_code = req.body.qrCode || null;
    }

    if (Object.keys(updates).length === 0) {
      return { success: false, message: "No fields provided to update" };
    }

    await row.update(updates);

    return {
      success: true,
      message: "Admin bank details updated successfully",
      data: row,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

// --- Supplier Payouts ---
export const getSupplierPayoutStats = async () => {
  try {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const completed = await Settlement.findAll({
      where: {
        entity_type: "supplier",
        settlement_status: "completed",
        settlement_date: { [Op.gte]: startOfMonth },
      },
      attributes: ["entity_id", "amount"],
    });
    const paidThisMonth = completed.reduce(
      (sum, s) => sum + Number(s.amount),
      0,
    );
    const supplierIds = [...new Set(completed.map((s) => s.entity_id))];
    const pendingRows = await Settlement.findAll({
      where: { entity_type: "supplier", settlement_status: "pending" },
      attributes: ["amount"],
    });
    const pendingPayouts = pendingRows.reduce(
      (sum, r) => sum + Number(r.amount),
      0,
    );
    return {
      success: true,
      data: {
        paid_this_month: paidThisMonth,
        pending_payouts: pendingPayouts,
        suppliers_paid: supplierIds.length,
        on_time_rate: completed.length ? 98.2 : 100,
      },
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const getSupplierPayoutList = async () => {
  try {
    const suppliers = await Supplier.findAll({
      attributes: ["supplier_id", "name", "email", "number", "account_status"],
    });
    // Fetch bank details separately to avoid hasOne duplicates
    const bankDetailsList = await supplier_bank_details.findAll({
      where: { supplier_id: suppliers.map(s => s.supplier_id) },
      attributes: ["supplier_id", "account_number", "ifsc_code", "bank_name", "account_holder_name", "branch_name"],
    });
    const bankBySupplier = {};
    for (const b of bankDetailsList) {
      if (!bankBySupplier[b.supplier_id]) bankBySupplier[b.supplier_id] = b;
    }
    const supplierIds = suppliers.map((s) => s.supplier_id);
    const lastSettlements = await Settlement.findAll({
      where: { entity_type: "supplier", entity_id: { [Op.in]: supplierIds } },
      order: [["created_at", "DESC"]],
    });
    const lastBySupplier = {};
    for (const s of lastSettlements) {
      if (lastBySupplier[s.entity_id] == null) {
        lastBySupplier[s.entity_id] = {
          settlement_date: s.settlement_date,
          amount: s.amount,
          settlement_status: s.settlement_status,
        };
      }
    }
    // Check payout eligibility: orders delivered T+N days ago with remitted/cod_collected
    const config = await getPlatformFeeConfig();
    const payoutDays = config.payoutCycleDays || 3;
    const cutoffDate = new Date(Date.now() - payoutDays * 24 * 60 * 60 * 1000);
    const eligibleCounts = await ShopifyOrder.findAll({
      where: {
        supplier_id: { [Op.in]: supplierIds },
        status: "Delivered",
        payment_status: { [Op.in]: ["cod_collected", "remitted"] },
        updatedAt: { [Op.lte]: cutoffDate },
      },
      attributes: ["supplier_id", [fn("COUNT", col("order_id")), "cnt"], [fn("SUM", col("supplier_payout")), "eligible_amount"]],
      group: ["supplier_id"],
      raw: true,
    });
    const eligibleBySupplier = {};
    for (const row of eligibleCounts) eligibleBySupplier[row.supplier_id] = { count: Number(row.cnt), amount: Number(row.eligible_amount) || 0 };

    // Pending balance: orders delivered but NOT yet T+N days old (still in cooldown)
    const pendingCounts = await ShopifyOrder.findAll({
      where: {
        supplier_id: { [Op.in]: supplierIds },
        status: "Delivered",
        payment_status: { [Op.in]: ["cod_collected", "remitted"] },
        updatedAt: { [Op.gt]: cutoffDate },
      },
      attributes: ["supplier_id", [fn("COUNT", col("order_id")), "cnt"], [fn("SUM", col("supplier_payout")), "pending_amount"]],
      group: ["supplier_id"],
      raw: true,
    });
    const pendingBySupplier = {};
    for (const row of pendingCounts) pendingBySupplier[row.supplier_id] = { count: Number(row.cnt), amount: Number(row.pending_amount) || 0 };

    // Total order counts per supplier
    const totalOrderCounts = await ShopifyOrder.findAll({
      where: { supplier_id: { [Op.in]: supplierIds } },
      attributes: ["supplier_id", [fn("COUNT", col("order_id")), "cnt"]],
      group: ["supplier_id"],
      raw: true,
    });
    const totalOrdersBySupplier = {};
    for (const row of totalOrderCounts) totalOrdersBySupplier[row.supplier_id] = Number(row.cnt);

    // Total settled amounts per supplier
    const settledAmounts = await Settlement.findAll({
      where: { entity_type: "supplier", entity_id: { [Op.in]: supplierIds }, settlement_status: "completed" },
      attributes: ["entity_id", [fn("SUM", col("amount")), "total"], [fn("COUNT", col("settlement_id")), "cnt"]],
      group: ["entity_id"],
      raw: true,
    });
    const settledBySupplier = {};
    for (const row of settledAmounts) settledBySupplier[row.entity_id] = { total: Number(row.total) || 0, count: Number(row.cnt) || 0 };

    // Penalty totals per supplier from ledger_entries (late dispatch penalties)
    const supplierPenalties = supplierIds.length
      ? await LedgerEntry.findAll({
          where: {
            entity_type: "supplier",
            entity_id: { [Op.in]: supplierIds },
            transaction_type: "debit",
          },
          attributes: ["entity_id", [fn("SUM", col("amount")), "total_penalties"], [fn("COUNT", col("ledger_id")), "penalty_count"]],
          group: ["entity_id"],
          raw: true,
        })
      : [];
    const penaltyBySupplier = {};
    for (const row of supplierPenalties) penaltyBySupplier[row.entity_id] = { total: Number(row.total_penalties) || 0, count: Number(row.penalty_count) || 0 };

    const data = await Promise.all(suppliers.map(async (s) => {
      const plain = s.get({ plain: true });
      const bank = bankBySupplier[plain.supplier_id];
      const last = lastBySupplier[plain.supplier_id];
      const wallet = await getWalletBalance("supplier", plain.supplier_id);
      const settled = settledBySupplier[plain.supplier_id];
      const penalties = penaltyBySupplier[plain.supplier_id];
      const grossEligible = eligibleBySupplier[plain.supplier_id]?.amount || 0;
      const totalPenalties = penalties?.total ?? 0;
      return {
        supplier_id: plain.supplier_id,
        name: plain.name,
        email: plain.email,
        number: plain.number,
        account_status: plain.account_status,
        has_bank_details: !!(bank && bank.account_number),
        bank_account_number: bank?.account_number ?? null,
        bank_ifsc: bank?.ifsc_code ?? null,
        bank_name: bank?.bank_name ?? null,
        bank_account_holder: bank?.account_holder_name ?? null,
        bank_branch: bank?.branch_name ?? null,
        last_settlement_date: last?.settlement_date ?? null,
        last_settlement_amount: last?.amount ?? null,
        last_settlement_status: last?.settlement_status ?? null,
        available_balance: wallet.balance,
        pending_balance: pendingBySupplier[plain.supplier_id]?.amount ?? 0,
        pending_order_count: pendingBySupplier[plain.supplier_id]?.count ?? 0,
        total_credits: wallet.totalCredit ?? 0,
        total_debits: wallet.totalDebit ?? 0,
        total_penalties: totalPenalties,
        penalty_count: penalties?.count ?? 0,
        total_orders: totalOrdersBySupplier[plain.supplier_id] || 0,
        total_settled_amount: settled?.total ?? 0,
        total_settlements: settled?.count ?? 0,
        eligible_order_count: eligibleBySupplier[plain.supplier_id]?.count || 0,
        eligible_amount: grossEligible,
        net_payable: Math.max(0, grossEligible - totalPenalties),
        eligible_for_payout: (eligibleBySupplier[plain.supplier_id]?.count || 0) > 0,
        payout_cycle_days: payoutDays,
      };
    }));
    return { success: true, data };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

// --- Partner (Reseller) Payouts ---
export const getPartnerPayoutStats = async () => {
  try {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const completed = await Settlement.findAll({
      where: {
        entity_type: "seller",
        settlement_status: "completed",
        settlement_date: { [Op.gte]: startOfMonth },
      },
      attributes: ["entity_id", "amount"],
    });
    const paidThisMonth = completed.reduce(
      (sum, s) => sum + Number(s.amount),
      0,
    );
    const partnerIds = [...new Set(completed.map((s) => s.entity_id))];
    const pendingRows = await Settlement.findAll({
      where: { entity_type: "seller", settlement_status: "pending" },
      attributes: ["amount"],
    });
    const pendingPayouts = pendingRows.reduce(
      (sum, r) => sum + Number(r.amount),
      0,
    );
    return {
      success: true,
      data: {
        paid_this_month: paidThisMonth,
        pending_payouts: pendingPayouts,
        partners_paid: partnerIds.length,
        on_time_rate: completed.length ? 99.1 : 100,
      },
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const getPartnerPayoutList = async () => {
  try {
    const resellers = await Reseller.findAll({
      attributes: ["reseller_id", "user_id", "status", "rto_score"],
      include: [
        {
          model: User,
          as: "user",
          required: false,
          attributes: ["name", "email", "phone_number"],
        },
      ],
    });
    const userIds = resellers.map((r) => r.user_id).filter(Boolean);
    const lastSettlements = await Settlement.findAll({
      where: { entity_type: "seller", entity_id: { [Op.in]: userIds } },
      order: [["created_at", "DESC"]],
    });
    const lastByPartner = {};
    for (const s of lastSettlements) {
      if (lastByPartner[s.entity_id] == null) {
        lastByPartner[s.entity_id] = {
          settlement_date: s.settlement_date,
          amount: s.amount,
          settlement_status: s.settlement_status,
        };
      }
    }
    // Check bank details for each reseller
    const bankRows = userIds.length
      ? await reseller_bank_details.findAll({
          where: { user_id: { [Op.in]: userIds } },
          attributes: ["user_id", "account_number", "ifsc_code", "bank_name", "account_holder_name", "branch_name"],
          raw: true,
        })
      : [];
    const bankByUser = {};
    for (const b of bankRows) {
      if (!bankByUser[b.user_id]) bankByUser[b.user_id] = b;
    }
    // Check payout eligibility for resellers
    const partnerConfig = await getPlatformFeeConfig();
    const partnerPayoutDays = partnerConfig.payoutCycleDays || 3;
    const partnerCutoff = new Date(Date.now() - partnerPayoutDays * 24 * 60 * 60 * 1000);
    const partnerEligible = userIds.length
      ? await ShopifyOrder.findAll({
          where: {
            dropshipper_id: { [Op.in]: userIds },
            status: "Delivered",
            payment_status: { [Op.in]: ["cod_collected", "remitted"] },
            updatedAt: { [Op.lte]: partnerCutoff },
          },
          attributes: ["dropshipper_id", [fn("COUNT", col("order_id")), "cnt"], [fn("SUM", col("dropshipper_margin")), "eligible_amount"]],
          group: ["dropshipper_id"],
          raw: true,
        })
      : [];
    const eligibleByPartner = {};
    for (const row of partnerEligible) eligibleByPartner[row.dropshipper_id] = { count: Number(row.cnt), amount: Number(row.eligible_amount) || 0 };

    // Pending balance: orders delivered but NOT yet T+N days old
    const partnerPending = userIds.length
      ? await ShopifyOrder.findAll({
          where: {
            dropshipper_id: { [Op.in]: userIds },
            status: "Delivered",
            payment_status: { [Op.in]: ["cod_collected", "remitted"] },
            updatedAt: { [Op.gt]: partnerCutoff },
          },
          attributes: ["dropshipper_id", [fn("COUNT", col("order_id")), "cnt"], [fn("SUM", col("dropshipper_margin")), "pending_amount"]],
          group: ["dropshipper_id"],
          raw: true,
        })
      : [];
    const pendingByPartner = {};
    for (const row of partnerPending) pendingByPartner[row.dropshipper_id] = { count: Number(row.cnt), amount: Number(row.pending_amount) || 0 };

    // Total order counts per reseller
    const partnerOrderCounts = userIds.length
      ? await ShopifyOrder.findAll({
          where: { dropshipper_id: { [Op.in]: userIds } },
          attributes: ["dropshipper_id", [fn("COUNT", col("order_id")), "cnt"]],
          group: ["dropshipper_id"],
          raw: true,
        })
      : [];
    const totalOrdersByPartner = {};
    for (const row of partnerOrderCounts) totalOrdersByPartner[row.dropshipper_id] = Number(row.cnt);

    // Total settled amounts per reseller
    const partnerSettledAmounts = userIds.length
      ? await Settlement.findAll({
          where: { entity_type: "seller", entity_id: { [Op.in]: userIds }, settlement_status: "completed" },
          attributes: ["entity_id", [fn("SUM", col("amount")), "total"], [fn("COUNT", col("settlement_id")), "cnt"]],
          group: ["entity_id"],
          raw: true,
        })
      : [];
    const settledByPartner = {};
    for (const row of partnerSettledAmounts) settledByPartner[row.entity_id] = { total: Number(row.total) || 0, count: Number(row.cnt) || 0 };

    // Penalty totals per reseller from ledger_entries (RTO penalties)
    const resellerPenalties = userIds.length
      ? await LedgerEntry.findAll({
          where: {
            entity_type: "reseller",
            entity_id: { [Op.in]: userIds },
            transaction_type: "debit",
          },
          attributes: ["entity_id", [fn("SUM", col("amount")), "total_penalties"], [fn("COUNT", col("ledger_id")), "penalty_count"]],
          group: ["entity_id"],
          raw: true,
        })
      : [];
    const penaltyByPartner = {};
    for (const row of resellerPenalties) penaltyByPartner[row.entity_id] = { total: Number(row.total_penalties) || 0, count: Number(row.penalty_count) || 0 };

    const data = await Promise.all(resellers.map(async (r) => {
      const plain = r.get({ plain: true });
      const user = plain.user;
      const last = lastByPartner[plain.user_id];
      const wallet = await getWalletBalance("reseller", plain.user_id);
      const settled = settledByPartner[plain.user_id];
      const penalties = penaltyByPartner[plain.user_id];
      const grossEligible = eligibleByPartner[plain.user_id]?.amount || 0;
      const totalPenalties = penalties?.total ?? 0;
      return {
        reseller_id: plain.reseller_id,
        user_id: plain.user_id,
        name: user?.name ?? null,
        email: user?.email ?? null,
        phone_number: user?.phone_number ?? null,
        status: plain.status,
        rto_score: plain.rto_score,
        has_bank_details: !!(bankByUser[plain.user_id]?.account_number),
        bank_account_number: bankByUser[plain.user_id]?.account_number ?? null,
        bank_ifsc: bankByUser[plain.user_id]?.ifsc_code ?? null,
        bank_name: bankByUser[plain.user_id]?.bank_name ?? null,
        bank_account_holder: bankByUser[plain.user_id]?.account_holder_name ?? null,
        bank_branch: bankByUser[plain.user_id]?.branch_name ?? null,
        last_settlement_date: last?.settlement_date ?? null,
        last_settlement_amount: last?.amount ?? null,
        last_settlement_status: last?.settlement_status ?? null,
        available_balance: wallet.balance,
        pending_balance: pendingByPartner[plain.user_id]?.amount ?? 0,
        pending_order_count: pendingByPartner[plain.user_id]?.count ?? 0,
        total_credits: wallet.totalCredit ?? 0,
        total_debits: wallet.totalDebit ?? 0,
        total_penalties: totalPenalties,
        penalty_count: penalties?.count ?? 0,
        total_orders: totalOrdersByPartner[plain.user_id] || 0,
        total_settled_amount: settled?.total ?? 0,
        total_settlements: settled?.count ?? 0,
        eligible_order_count: eligibleByPartner[plain.user_id]?.count || 0,
        eligible_amount: grossEligible,
        net_payable: Math.max(0, grossEligible - totalPenalties),
        eligible_for_payout: (eligibleByPartner[plain.user_id]?.count || 0) > 0,
        payout_cycle_days: partnerPayoutDays,
      };
    }));
    return { success: true, data };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

// --- Settlement Reports ---
export const getSettlementStats = async () => {
  try {
    const gmvResult = await Order.sum("total_amount", { where: {} });
    const totalGmv = Number(gmvResult || 0);
    const allSettlements = await Settlement.findAll({
      attributes: ["amount", "settlement_status"],
    });
    const totalPayouts = allSettlements
      .filter((s) => s.settlement_status === "completed")
      .reduce((sum, s) => sum + Number(s.amount), 0);
    const completedCount = allSettlements.filter(
      (s) => s.settlement_status === "completed",
    ).length;
    const reconciliationRate = allSettlements.length
      ? (completedCount / allSettlements.length) * 100
      : 100;
    // Platform revenue = sum of platform credit ledger entries
    const platformWallet = await getWalletBalance("platform", null);
    return {
      success: true,
      data: {
        total_gmv: totalGmv,
        total_payouts: totalPayouts,
        platform_revenue: platformWallet.totalCredit,
        reconciliation_rate: Math.round(reconciliationRate * 10) / 10,
      },
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const getSettlementList = async (req) => {
  try {
    const { entity_type, status, date_from, date_to } = req.query;
    const where = {};
    if (entity_type) where.entity_type = entity_type;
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
    const supplierIds = [
      ...new Set(
        settlements
          .filter((s) => s.entity_type === "supplier")
          .map((s) => s.entity_id),
      ),
    ];
    const sellerIds = [
      ...new Set(
        settlements
          .filter((s) => s.entity_type === "seller")
          .map((s) => s.entity_id),
      ),
    ];
    const suppliers = supplierIds.length
      ? await Supplier.findAll({
        where: { supplier_id: supplierIds },
        attributes: ["supplier_id", "name"],
      })
      : [];
    const resellers = sellerIds.length
      ? await Reseller.findAll({
        where: { user_id: sellerIds },
        include: [{ model: User, as: "user", attributes: ["name"] }],
      })
      : [];
    const nameBySupplier = Object.fromEntries(
      suppliers.map((s) => [s.supplier_id, s.name]),
    );
    const nameBySeller = Object.fromEntries(
      resellers.map((r) => [r.user_id, r.user?.name ?? "—"]),
    );
    const data = settlements.map((s) => ({
      settlement_id: s.settlement_id,
      entity_type: s.entity_type,
      entity_id: s.entity_id,
      entity_name:
        s.entity_type === "supplier"
          ? (nameBySupplier[s.entity_id] ?? "—")
          : (nameBySeller[s.entity_id] ?? "—"),
      amount: s.amount,
      settlement_status: s.settlement_status,
      bank_reference: s.bank_reference,
      payment_proof: s.payment_proof,
      settlement_date: s.settlement_date,
      created_at: s.createdAt,
    }));
    return { success: true, data };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

// --- Transaction History (Ledger) ---
export const getTransactionStats = async () => {
  try {
    const entries = await LedgerEntry.findAll({
      attributes: ["amount", "transaction_type"],
    });
    const totalTransactions = entries.length;
    const totalValue = entries.reduce(
      (sum, e) => sum + Math.abs(Number(e.amount)),
      0,
    );
    return {
      success: true,
      data: {
        total_transactions: totalTransactions,
        total_value: totalValue,
        success_rate: totalTransactions ? 99.98 : 100,
        failed_retried: 0,
      },
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const getTransactionList = async (req) => {
  try {
    const { entity_type, type: reference_type, date_from, date_to } = req.query;
    const where = {};
    if (entity_type) where.entity_type = entity_type;
    if (reference_type) where.reference_type = reference_type;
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
    const supplierIds = [
      ...new Set(
        entries
          .filter((e) => e.entity_type === "supplier" && e.entity_id)
          .map((e) => e.entity_id),
      ),
    ];
    const resellerIds = [
      ...new Set(
        entries
          .filter((e) => e.entity_type === "reseller" && e.entity_id)
          .map((e) => e.entity_id),
      ),
    ];
    const suppliers = supplierIds.length
      ? await Supplier.findAll({
        where: { supplier_id: supplierIds },
        attributes: ["supplier_id", "name"],
      })
      : [];
    const resellers = resellerIds.length
      ? await Reseller.findAll({
        where: { user_id: resellerIds },
        include: [{ model: User, as: "user", attributes: ["name"] }],
      })
      : [];
    const nameBySupplier = Object.fromEntries(
      suppliers.map((s) => [s.supplier_id, s.name]),
    );
    const nameByReseller = Object.fromEntries(
      resellers.map((r) => [r.user_id, r.user?.name ?? "—"]),
    );
    const data = entries.map((e) => ({
      ledger_id: e.ledger_id,
      created_at: e.createdAt,
      reference_type: e.reference_type,
      reference_id: e.reference_id,
      entity_type: e.entity_type,
      entity_id: e.entity_id,
      entity_name:
        e.entity_type === "platform"
          ? "Platform"
          : e.entity_type === "supplier"
            ? (nameBySupplier[e.entity_id] ?? "—")
            : (nameByReseller[e.entity_id] ?? "—"),
      transaction_type: e.transaction_type,
      amount: e.amount,
      balance_after: e.balance_after,
      description: e.description,
    }));
    return { success: true, data };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

// --- Wallet Management (derived from LedgerEntry) ---
export const getWalletStats = async () => {
  try {
    const entries = await LedgerEntry.findAll({
      where: {
        entity_type: { [Op.in]: ["supplier", "reseller"] },
        entity_id: { [Op.ne]: null },
      },
      attributes: ["entity_type", "entity_id", "amount", "transaction_type"],
    });
    let supplierTotal = 0;
    let partnerTotal = 0;
    const seen = new Set();
    for (const e of entries) {
      const key = `${e.entity_type}:${e.entity_id}`;
      if (!seen.has(key)) seen.add(key);
      const amt = Number(e.amount) * (e.transaction_type === "credit" ? 1 : -1);
      if (e.entity_type === "supplier") supplierTotal += amt;
      else if (e.entity_type === "reseller") partnerTotal += amt;
    }
    const totalBalance = supplierTotal + partnerTotal;
    return {
      success: true,
      data: {
        total_wallet_balance: totalBalance,
        supplier_wallets_total: supplierTotal,
        partner_wallets_total: partnerTotal,
        active_wallets: seen.size,
      },
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const getWalletList = async () => {
  try {
    const config = await getPlatformFeeConfig();
    const payoutDays = config.payoutCycleDays || 3;
    const cutoffDate = new Date(Date.now() - payoutDays * 24 * 60 * 60 * 1000);

    const [suppliers, resellers, entries] = await Promise.all([
      Supplier.findAll({ attributes: ["supplier_id", "name", "email", "number"] }),
      Reseller.findAll({
        include: [{ model: User, as: "user", attributes: ["name", "email", "phone_number"] }],
        attributes: ["reseller_id", "user_id"],
      }),
      LedgerEntry.findAll({
        where: {
          entity_type: { [Op.in]: ["supplier", "reseller"] },
          entity_id: { [Op.ne]: null },
        },
        attributes: [
          "entity_type",
          "entity_id",
          "amount",
          "transaction_type",
          "createdAt",
        ],
      }),
    ]);

    // Aggregate ledger entries per entity
    const byEntity = {};
    for (const e of entries) {
      const key = `${e.entity_type}:${e.entity_id}`;
      if (!byEntity[key])
        byEntity[key] = { balance: 0, last_activity: e.createdAt };
      byEntity[key].balance +=
        Number(e.amount) * (e.transaction_type === "credit" ? 1 : -1);
      if (new Date(e.createdAt) > new Date(byEntity[key].last_activity))
        byEntity[key].last_activity = e.createdAt;
    }

    // Pending balance: orders delivered but NOT yet past T+N cutoff (not yet eligible for settlement)
    const supplierIds = suppliers.map((s) => s.supplier_id);
    const resellerUserIds = resellers.map((r) => r.user_id).filter(Boolean);

    const [supplierPending, partnerPending] = await Promise.all([
      supplierIds.length ? ShopifyOrder.findAll({
        where: {
          supplier_id: { [Op.in]: supplierIds },
          status: "Delivered",
          payment_status: { [Op.in]: ["cod_collected", "remitted"] },
          updatedAt: { [Op.gt]: cutoffDate },
        },
        attributes: ["supplier_id", [fn("SUM", col("supplier_payout")), "total"]],
        group: ["supplier_id"],
        raw: true,
      }) : [],
      resellerUserIds.length ? ShopifyOrder.findAll({
        where: {
          dropshipper_id: { [Op.in]: resellerUserIds },
          status: "Delivered",
          payment_status: { [Op.in]: ["cod_collected", "remitted"] },
          updatedAt: { [Op.gt]: cutoffDate },
        },
        attributes: ["dropshipper_id", [fn("SUM", col("dropshipper_margin")), "total"]],
        group: ["dropshipper_id"],
        raw: true,
      }) : [],
    ]);

    const pendingBySupplier = {};
    for (const row of supplierPending) pendingBySupplier[row.supplier_id] = Number(row.total) || 0;
    const pendingByPartner = {};
    for (const row of partnerPending) pendingByPartner[row.dropshipper_id] = Number(row.total) || 0;

    const data = [
      ...suppliers.map((s) => {
        const v = byEntity[`supplier:${s.supplier_id}`] || {
          balance: 0,
          last_activity: null,
        };
        return {
          entity_type: "supplier",
          entity_id: s.supplier_id,
          entity_name: s.name ?? "—",
          entity_email: s.email ?? null,
          entity_phone: s.number ?? null,
          available_balance: Math.round(v.balance * 100) / 100,
          pending_balance: pendingBySupplier[s.supplier_id] || 0,
          total_credits: 0,
          total_debits: 0,
          last_activity: v.last_activity ? new Date(v.last_activity).toISOString() : null,
        };
      }),
      ...resellers.map((r) => {
        const v = byEntity[`reseller:${r.user_id}`] || {
          balance: 0,
          last_activity: null,
        };
        return {
          entity_type: "partner",
          entity_id: r.user_id,
          entity_name: r.user?.name ?? "—",
          entity_email: r.user?.email ?? null,
          entity_phone: r.user?.phone_number ?? null,
          available_balance: Math.round(v.balance * 100) / 100,
          pending_balance: pendingByPartner[r.user_id] || 0,
          total_credits: 0,
          total_debits: 0,
          last_activity: v.last_activity ? new Date(v.last_activity).toISOString() : null,
        };
      }),
    ];

    // Fill in total_credits / total_debits from the aggregated ledger
    for (const row of data) {
      const entType = row.entity_type === "partner" ? "reseller" : row.entity_type;
      let credits = 0, debits = 0;
      for (const e of entries) {
        if (e.entity_type === entType && e.entity_id === row.entity_id) {
          if (e.transaction_type === "credit") credits += Number(e.amount);
          else debits += Number(e.amount);
        }
      }
      row.total_credits = Math.round(credits * 100) / 100;
      row.total_debits = Math.round(debits * 100) / 100;
    }

    data.sort(
      (a, b) =>
        (b.last_activity ? new Date(b.last_activity).getTime() : 0) -
        (a.last_activity ? new Date(a.last_activity).getTime() : 0),
    );
    return { success: true, data };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const getAdminBankDetailsForSupplier = async () => {
  try {
    const row = await PlatformSetting.findAll({});
    return row;

    if (!row) {
      return { success: false, message: "Admin bank details not found" };
    }

    return {
      success: true,
      message: "Admin bank details fetched successfully",
      data: row,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

const normalizeIdentityText = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const toTimestamp = (value) => {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

const pickPrimaryResellerRecord = (rows = []) => {
  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }

  return rows.reduce((best, current) => {
    if (!best) return current;

    const bestTime = Math.max(
      toTimestamp(best.createdAt),
      toTimestamp(best.updatedAt),
    );
    const currentTime = Math.max(
      toTimestamp(current.createdAt),
      toTimestamp(current.updatedAt),
    );

    if (currentTime === bestTime) {
      const bestStatusScore = best.status === "active" ? 1 : 0;
      const currentStatusScore = current.status === "active" ? 1 : 0;
      return currentStatusScore > bestStatusScore ? current : best;
    }

    return currentTime > bestTime ? current : best;
  }, null);
};

const mapDropshipperKycPayloadFromUser = (
  userRow,
  includeDocumentPayload = false,
) => {
  const plain = toPlainRow(userRow);
  const bankDetails = plain.bank_details || null;
  const gstDetails = plain.gst_details || null;
  const kycDetails = plain.kyc_details || null;
  const primaryReseller = pickPrimaryResellerRecord(plain.resellers || []);

  const resolvedKyc = resolveDropshipperKycStatus({
    bankDetails,
    gstDetails,
    kycDetails,
  });

  const sortTimestamp = Math.max(
    toTimestamp(plain.createdAt),
    toTimestamp(primaryReseller?.createdAt),
    toTimestamp(primaryReseller?.updatedAt),
    toTimestamp(kycDetails?.submitted_at),
    toTimestamp(kycDetails?.updatedAt),
  );

  return {
    reseller_id: primaryReseller?.reseller_id || plain.user_id,
    user_id: plain.user_id,
    status: primaryReseller?.status || "active",
    rto_score: Number(primaryReseller?.rto_score ?? 0),
    user: {
      user_id: plain.user_id,
      name: plain.name,
      email: plain.email,
      phone_number: plain.phone_number,
      role: plain.role,
      status: plain.status,
    },
    kyc_status: resolvedKyc.status,
    kyc_message: resolvedKyc.message,
    kyc_rejection_reason: resolvedKyc.rejectionReason,
    kyc_submitted_at: kycDetails?.submitted_at || null,
    kyc_reviewed_at: kycDetails?.reviewed_at || null,
    kyc_details: includeDocumentPayload ? kycDetails : null,
    gst_details: includeDocumentPayload ? gstDetails : null,
    bank_details: includeDocumentPayload ? bankDetails : null,
    kyc_documents_complete:
      resolvedKyc.hasBankDetails && resolvedKyc.hasGstDetails,
    _sort_timestamp: sortTimestamp,
  };
};

const buildDropshipperDedupKey = (row, index) => {
  const email = normalizeIdentityText(row?.user?.email);
  if (email) return `email:${email}`;

  const phone = normalizeIdentityText(row?.user?.phone_number);
  if (phone) return `phone:${phone}`;

  const userId = normalizeIdentityText(row?.user_id);
  if (userId) return `user:${userId}`;

  const resellerId = normalizeIdentityText(row?.reseller_id);
  if (resellerId) return `reseller:${resellerId}`;

  return `row:${index}`;
};

const preferDropshipperRow = (incoming, existing) => {
  const incomingTs = Number(incoming?._sort_timestamp || 0);
  const existingTs = Number(existing?._sort_timestamp || 0);

  if (incomingTs !== existingTs) {
    return incomingTs > existingTs;
  }

  const incomingHasRealResellerId =
    Boolean(incoming?.reseller_id) && incoming?.reseller_id !== incoming?.user_id;
  const existingHasRealResellerId =
    Boolean(existing?.reseller_id) && existing?.reseller_id !== existing?.user_id;

  if (incomingHasRealResellerId !== existingHasRealResellerId) {
    return incomingHasRealResellerId;
  }

  return false;
};

const dedupeDropshipperRows = (rows = []) => {
  const byKey = new Map();

  rows.forEach((row, index) => {
    const key = buildDropshipperDedupKey(row, index);
    const existing = byKey.get(key);
    if (!existing || preferDropshipperRow(row, existing)) {
      byKey.set(key, row);
    }
  });

  return Array.from(byKey.values())
    .sort((a, b) => Number(b?._sort_timestamp || 0) - Number(a?._sort_timestamp || 0))
    .map((row) => {
      const { _sort_timestamp, ...clean } = row;
      return clean;
    });
};

const fetchAllDropshipperRows = async (options = {}) => {
  const page = Math.max(parsePositiveInt(options.page, 1), 1);
  const limit = Math.min(
    Math.max(parsePositiveInt(options.limit, 20), 1),
    Math.max(parsePositiveInt(options.maxLimit, 100), 1),
  );
  const offset = (page - 1) * limit;
  const searchText = String(options.search || "").trim();
  const includeDocumentPayload = options.includeDocumentPayload === true;

  const where = { role: "RESELLER" };
  if (searchText) {
    where[Op.or] = [
      { name: { [Op.iLike]: `%${searchText}%` } },
      { email: { [Op.iLike]: `%${searchText}%` } },
      { phone_number: { [Op.iLike]: `%${searchText}%` } },
    ];
  }

  const totalCount = Number(await User.count({ where })) || 0;
  const users = await User.findAll({
    where,
    attributes: [
      "user_id",
      "name",
      "email",
      "phone_number",
      "role",
      "status",
      "createdAt",
    ],
    include: [
      {
        model: DropshipperKyc,
        as: "kyc_details",
        required: false,
        attributes: DROPSHIPPER_KYC_ATTRIBUTES,
      },
      {
        model: reseller_gst_details,
        as: "gst_details",
        required: false,
        attributes: includeDocumentPayload
          ? DROPSHIPPER_GST_FULL_ATTRIBUTES
          : DROPSHIPPER_GST_MIN_ATTRIBUTES,
      },
      {
        model: reseller_bank_details,
        as: "bank_details",
        required: false,
        attributes: includeDocumentPayload
          ? DROPSHIPPER_BANK_FULL_ATTRIBUTES
          : DROPSHIPPER_BANK_MIN_ATTRIBUTES,
      },
    ],
    order: [["createdAt", "DESC"]],
    limit,
    offset,
  });

  const userIds = users.map((row) => row.user_id).filter(Boolean);
  const userIdBatches = chunkArray(userIds);
  const resellerRows = [];

  for (const userIdBatch of userIdBatches) {
    const rows = await Reseller.findAll({
      where: { user_id: { [Op.in]: userIdBatch } },
      attributes: [
        "reseller_id",
        "user_id",
        "status",
        "rto_score",
        "createdAt",
        "updatedAt",
      ],
      order: [["user_id", "ASC"], ["updatedAt", "DESC"], ["createdAt", "DESC"]],
      raw: true,
    });

    resellerRows.push(...rows);
  }

  const resellerRowsByUser = new Map();
  resellerRows.forEach((row) => {
    const key = row?.user_id;
    if (!key) return;

    const currentRows = resellerRowsByUser.get(key);
    if (currentRows) {
      currentRows.push(row);
    } else {
      resellerRowsByUser.set(key, [row]);
    }
  });

  const mergedRows = users.map((userRow) => {
    const plainUser = toPlainRow(userRow);
    return {
      ...plainUser,
      resellers: resellerRowsByUser.get(plainUser.user_id) || [],
    };
  });

  const mappedRows = mergedRows.map((row) =>
    mapDropshipperKycPayloadFromUser(row, includeDocumentPayload),
  );
  const data = dedupeDropshipperRows(mappedRows);

  return {
    data,
    totalCount,
    pagination: buildPaginationMeta({
      page,
      limit,
      totalItems: totalCount,
    }),
  };
};

const SHOPIFY_ADMIN_TIMEZONE = "Asia/Kolkata";
const SHOPIFY_IST_OFFSET_MS = 330 * 60 * 1000;
const SHOPIFY_MANAGER_SETTINGS_KEY = "SHOPIFY_STORE_MANAGER_SETTINGS";
const SHOPIFY_STATUS_REASON_MAX_LENGTH = 1000;

const toNumberSafe = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeStoreStatusFilter = (value) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (normalized === "active" || normalized === "inactive") {
    return normalized;
  }
  return "all";
};

const normalizeShopifyStatusReason = (value) => {
  const normalized = String(value ?? "").trim();
  if (!normalized) return "";
  if (normalized.length <= SHOPIFY_STATUS_REASON_MAX_LENGTH) {
    return normalized;
  }
  return normalized.slice(0, SHOPIFY_STATUS_REASON_MAX_LENGTH);
};

const toIstDayKey = (dateValue) =>
  new Date(dateValue).toLocaleDateString("en-CA", {
    timeZone: SHOPIFY_ADMIN_TIMEZONE,
  });

const normalizeStoreDomain = (value) =>
  String(value || "")
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .trim();

const parseShopifyManagerSettings = (value) =>
  value && typeof value === "object" ? value : {};

const getShopifyManagerByUserMap = (settingValue) => {
  const byUser = settingValue?.byUser;
  return byUser && typeof byUser === "object" ? byUser : {};
};

const getShopifyAdminControlByUserId = async () => {
  const row = await PlatformSetting.findOne({
    where: { setting_key: SHOPIFY_MANAGER_SETTINGS_KEY },
    attributes: ["setting_value"],
    raw: true,
  });
  const settingValue = parseShopifyManagerSettings(row?.setting_value);
  const byUser = getShopifyManagerByUserMap(settingValue);
  const controlByUserId = new Map();

  Object.entries(byUser).forEach(([userId, userSetting]) => {
    const normalizedUserId = String(userId || "").trim();
    if (!normalizedUserId) return;

    const disabledStoreIds = new Set(
      Array.isArray(userSetting?.disabledStoreIds)
        ? userSetting.disabledStoreIds
            .map((value) => String(value || "").trim())
            .filter(Boolean)
        : [],
    );

    controlByUserId.set(normalizedUserId, {
      adminDisabled: Boolean(userSetting?.adminDisabled),
      disabledStoreIds,
    });
  });

  return controlByUserId;
};

const getShopifyDisabledStoreIdSetForUser = async (userId, transaction = null) => {
  const normalizedUserId = String(userId || "").trim();
  if (!normalizedUserId) {
    return new Set();
  }

  const row = await PlatformSetting.findOne({
    where: { setting_key: SHOPIFY_MANAGER_SETTINGS_KEY },
    attributes: ["setting_value"],
    ...(transaction ? { transaction } : {}),
    raw: true,
  });

  const settingValue = parseShopifyManagerSettings(row?.setting_value);
  const byUser = getShopifyManagerByUserMap(settingValue);
  const userSetting =
    byUser[normalizedUserId] && typeof byUser[normalizedUserId] === "object"
      ? byUser[normalizedUserId]
      : {};

  return new Set(
    Array.isArray(userSetting?.disabledStoreIds)
      ? userSetting.disabledStoreIds
          .map((value) => String(value || "").trim())
          .filter(Boolean)
      : [],
  );
};

const setShopifyAdminDisabledForUser = async (
  userId,
  adminDisabled,
  transaction = null,
  actionMeta = null,
) => {
  const normalizedUserId = String(userId || "").trim();
  if (!normalizedUserId) return;

  const options = transaction ? { transaction } : {};
  const currentRow = await PlatformSetting.findOne({
    where: { setting_key: SHOPIFY_MANAGER_SETTINGS_KEY },
    ...options,
  });

  const existingValue = parseShopifyManagerSettings(currentRow?.setting_value);
  const byUser = getShopifyManagerByUserMap(existingValue);
  const existingUserSetting =
    byUser[normalizedUserId] && typeof byUser[normalizedUserId] === "object"
      ? byUser[normalizedUserId]
      : {};

  const existingDisabledStoreIds = Array.isArray(
    existingUserSetting?.disabledStoreIds,
  )
    ? existingUserSetting.disabledStoreIds
        .map((value) => String(value || "").trim())
        .filter(Boolean)
    : [];
  const disabledStoreIdSet = new Set(existingDisabledStoreIds);

  const actionStoreId = String(actionMeta?.storeId || "").trim();
  if (actionStoreId) {
    if (Boolean(actionMeta?.isActive)) {
      disabledStoreIdSet.delete(actionStoreId);
    } else {
      disabledStoreIdSet.add(actionStoreId);
    }
  }

  const nextUserSetting = {
    ...existingUserSetting,
    adminDisabled: Boolean(adminDisabled),
    disabledStoreIds: Array.from(disabledStoreIdSet),
    updatedAt: new Date().toISOString(),
  };
  if (actionMeta && typeof actionMeta === "object") {
    nextUserSetting.lastStatusChange = {
      ...(existingUserSetting?.lastStatusChange || {}),
      ...actionMeta,
    };
  }

  const nextValue = {
    ...existingValue,
    byUser: {
      ...byUser,
      [normalizedUserId]: nextUserSetting,
    },
  };

  if (currentRow) {
    await currentRow.update({ setting_value: nextValue }, options);
    return;
  }

  await PlatformSetting.create(
    {
      setting_key: SHOPIFY_MANAGER_SETTINGS_KEY,
      setting_value: nextValue,
      description:
        "Per-reseller Shopify Store Manager preferences and admin controls",
    },
    options,
  );
};

const getShopifyIstWindows = (now = new Date()) => {
  const nowIst = new Date(now.getTime() + SHOPIFY_IST_OFFSET_MS);
  const startOfTodayIst = new Date(nowIst);
  startOfTodayIst.setHours(0, 0, 0, 0);

  const startOfTomorrowIst = new Date(startOfTodayIst);
  startOfTomorrowIst.setDate(startOfTomorrowIst.getDate() + 1);

  const startOf7DaysIst = new Date(startOfTodayIst);
  startOf7DaysIst.setDate(startOf7DaysIst.getDate() - 6);

  const startOf14DaysIst = new Date(startOfTodayIst);
  startOf14DaysIst.setDate(startOf14DaysIst.getDate() - 13);

  const startOfTodayUtc = new Date(startOfTodayIst.getTime() - SHOPIFY_IST_OFFSET_MS);
  const startOfTomorrowUtc = new Date(
    startOfTomorrowIst.getTime() - SHOPIFY_IST_OFFSET_MS,
  );
  const startOf7DaysUtc = new Date(
    startOf7DaysIst.getTime() - SHOPIFY_IST_OFFSET_MS,
  );
  const startOf14DaysUtc = new Date(
    startOf14DaysIst.getTime() - SHOPIFY_IST_OFFSET_MS,
  );

  const dayWindows14 = [];
  for (let day = 0; day < 14; day += 1) {
    const startUtc = new Date(startOf14DaysUtc);
    startUtc.setUTCDate(startUtc.getUTCDate() + day);

    const endUtc = new Date(startUtc);
    endUtc.setUTCDate(endUtc.getUTCDate() + 1);

    const dayLabel = startUtc.toLocaleDateString("en-IN", {
      timeZone: SHOPIFY_ADMIN_TIMEZONE,
      day: "2-digit",
      month: "short",
    });

    dayWindows14.push({
      key: toIstDayKey(startUtc),
      label: dayLabel,
      startUtc,
      endUtc,
    });
  }

  return {
    now,
    startOfTodayUtc,
    startOfTomorrowUtc,
    startOf7DaysUtc,
    startOf14DaysUtc,
    dayWindows14,
  };
};

const buildResellerStatusByUserId = (rows = []) => {
  const byUserId = new Map();
  rows.forEach((row) => {
    const userId = String(row?.user_id || "").trim();
    if (!userId) return;
    if (!byUserId.has(userId)) {
      byUserId.set(userId, String(row?.status || "active").toLowerCase());
    }
  });
  return byUserId;
};

const fetchShopifyMetricsByUser = async (userIds = [], windows = getShopifyIstWindows()) => {
  const distinctUserIds = Array.from(new Set(userIds.filter(Boolean)));
  const empty = new Map();
  if (distinctUserIds.length === 0) {
    return empty;
  }

  const [productRows, orderAllTimeRows, orderTodayRows, order7dRows] =
    await Promise.all([
      DropshipperShopifyPrice.findAll({
        where: {
          user_id: { [Op.in]: distinctUserIds },
          shopify_product_id: { [Op.ne]: null },
        },
        attributes: [
          "user_id",
          [fn("COUNT", fn("DISTINCT", col("shopify_product_id"))), "total_products"],
        ],
        group: ["user_id"],
        raw: true,
      }),
      ShopifyOrder.findAll({
        where: {
          dropshipper_id: { [Op.in]: distinctUserIds },
        },
        attributes: [
          "dropshipper_id",
          [fn("COUNT", col("order_id")), "total_orders"],
          [fn("COALESCE", fn("SUM", col("total_price")), 0), "revenue"],
        ],
        group: ["dropshipper_id"],
        raw: true,
      }),
      ShopifyOrder.findAll({
        where: {
          dropshipper_id: { [Op.in]: distinctUserIds },
          createdAt: {
            [Op.gte]: windows.startOfTodayUtc,
            [Op.lt]: windows.startOfTomorrowUtc,
          },
        },
        attributes: [
          "dropshipper_id",
          [fn("COUNT", col("order_id")), "today_orders"],
        ],
        group: ["dropshipper_id"],
        raw: true,
      }),
      ShopifyOrder.findAll({
        where: {
          dropshipper_id: { [Op.in]: distinctUserIds },
          createdAt: {
            [Op.gte]: windows.startOf7DaysUtc,
            [Op.lt]: windows.startOfTomorrowUtc,
          },
        },
        attributes: [
          "dropshipper_id",
          [fn("COUNT", col("order_id")), "orders_7d"],
        ],
        group: ["dropshipper_id"],
        raw: true,
      }),
    ]);

  const metricsByUserId = new Map(
    distinctUserIds.map((userId) => [
      userId,
      {
        total_products: 0,
        total_orders: 0,
        today_orders: 0,
        orders_7d: 0,
        revenue: 0,
      },
    ]),
  );

  productRows.forEach((row) => {
    const userId = String(row?.user_id || "").trim();
    if (!userId || !metricsByUserId.has(userId)) return;
    metricsByUserId.get(userId).total_products = toNumberSafe(row?.total_products);
  });

  orderAllTimeRows.forEach((row) => {
    const userId = String(row?.dropshipper_id || "").trim();
    if (!userId || !metricsByUserId.has(userId)) return;
    metricsByUserId.get(userId).total_orders = toNumberSafe(row?.total_orders);
    metricsByUserId.get(userId).revenue = toNumberSafe(row?.revenue);
  });

  orderTodayRows.forEach((row) => {
    const userId = String(row?.dropshipper_id || "").trim();
    if (!userId || !metricsByUserId.has(userId)) return;
    metricsByUserId.get(userId).today_orders = toNumberSafe(row?.today_orders);
  });

  order7dRows.forEach((row) => {
    const userId = String(row?.dropshipper_id || "").trim();
    if (!userId || !metricsByUserId.has(userId)) return;
    metricsByUserId.get(userId).orders_7d = toNumberSafe(row?.orders_7d);
  });

  return metricsByUserId;
};

const aggregateShopifySummary = (userIds = [], metricsByUserId = new Map()) => {
  return userIds.reduce(
    (acc, userId) => {
      const metrics = metricsByUserId.get(userId) || {};
      acc.products_listed += toNumberSafe(metrics.total_products);
      acc.orders_all_time += toNumberSafe(metrics.total_orders);
      acc.orders_7d += toNumberSafe(metrics.orders_7d);
      acc.orders_today += toNumberSafe(metrics.today_orders);
      acc.revenue += toNumberSafe(metrics.revenue);
      return acc;
    },
    {
      products_listed: 0,
      orders_all_time: 0,
      orders_7d: 0,
      orders_today: 0,
      revenue: 0,
    },
  );
};

const syncUserShopifyDefaultsFromAdmin = async (userId, transaction = null) => {
  await User.update(
    {
      shopify_store: null,
      shopify_access_token: null,
    },
    {
      where: { user_id: userId },
      transaction,
    },
  );
};

const fetchShopifyOrderItemsByOrderIds = async (orderIds = []) => {
  const distinctOrderIds = Array.from(new Set(orderIds.filter(Boolean)));
  if (distinctOrderIds.length === 0) {
    return [];
  }

  const batches = chunkArray(distinctOrderIds, 2000);
  const allRows = [];
  for (const batch of batches) {
    const rows = await ShopifyOrderItem.findAll({
      where: { order_id: { [Op.in]: batch } },
      attributes: [
        "order_id",
        "product_id",
        "supplier_id",
        "title",
        "quantity",
        "price",
      ],
      raw: true,
    });
    allRows.push(...rows);
  }

  const foundOrderIds = new Set(
    allRows.map((row) => String(row?.order_id || "").trim()).filter(Boolean),
  );
  const missingOrderIds = distinctOrderIds.filter(
    (orderId) => !foundOrderIds.has(String(orderId).trim()),
  );

  if (missingOrderIds.length > 0) {
    const fallbackOrders = await ShopifyOrder.findAll({
      where: { order_id: { [Op.in]: missingOrderIds } },
      attributes: ["order_id", "supplier_id", "items_json"],
      raw: true,
    });

    for (const order of fallbackOrders) {
      const orderId = String(order?.order_id || "").trim();
      if (!orderId) continue;

      const defaultSupplierId = String(order?.supplier_id || "").trim() || null;
      const items = Array.isArray(order?.items_json) ? order.items_json : [];
      for (const item of items) {
        const itemSupplierId =
          String(
            item?.supplierId || item?.supplier_id || defaultSupplierId || "",
          ).trim() || null;
        const quantity = toNumberSafe(item?.quantity);
        const price = toNumberSafe(item?.price);
        const productId =
          String(item?.productId || item?.product_id || "").trim() || null;
        const title =
          String(item?.title || item?.variantTitle || item?.sku || "").trim() ||
          "Untitled product";

        allRows.push({
          order_id: orderId,
          product_id: productId,
          supplier_id: itemSupplierId,
          title,
          quantity,
          price,
        });
      }
    }
  }

  return allRows;
};

const buildShopifyStoreSearchWhere = async (searchText = "") => {
  const search = String(searchText || "").trim();
  if (!search) {
    return {};
  }

  const userMatches = await User.findAll({
    where: {
      role: "RESELLER",
      [Op.or]: [
        { name: { [Op.iLike]: `%${search}%` } },
        { email: { [Op.iLike]: `%${search}%` } },
        { phone_number: { [Op.iLike]: `%${search}%` } },
      ],
    },
    attributes: ["user_id"],
    raw: true,
  });

  const matchedUserIds = userMatches
    .map((row) => String(row?.user_id || "").trim())
    .filter(Boolean);

  const orConditions = [
    { store_name: { [Op.iLike]: `%${search}%` } },
    { store_url: { [Op.iLike]: `%${search}%` } },
  ];
  if (matchedUserIds.length > 0) {
    orConditions.push({ user_id: { [Op.in]: matchedUserIds } });
  }

  return {
    [Op.or]: orConditions,
  };
};

export const getAdminShopifyStores = async (req) => {
  try {
    const pagination = parsePaginationParams(req, {
      defaultLimit: 20,
      maxLimit: 100,
    });
    const statusFilter = normalizeStoreStatusFilter(req?.query?.status);
    const searchText = String(req?.query?.search || "").trim();
    const windows = getShopifyIstWindows();

    const baseWhere = {
      uninstalled_at: null,
      ...(await buildShopifyStoreSearchWhere(searchText)),
    };

    const candidateUserRows = await ShopifyStore.findAll({
      where: baseWhere,
      attributes: [[fn("DISTINCT", col("user_id")), "user_id"]],
      raw: true,
    });

    const candidateUserIds = Array.from(
      new Set(
        candidateUserRows
          .map((row) => String(row?.user_id || "").trim())
          .filter(Boolean),
      ),
    );

    if (candidateUserIds.length === 0) {
      return {
        success: true,
        data: [],
        count: 0,
        summary: {
          stores: 0,
          active: 0,
          inactive: 0,
          dropshippers: 0,
          active_dropshippers: 0,
          inactive_dropshippers: 0,
          products_listed: 0,
          orders_all_time: 0,
          orders_7d: 0,
          orders_today: 0,
          revenue: 0,
        },
        pagination: buildPaginationMeta({
          page: pagination.page,
          limit: pagination.limit,
          totalItems: 0,
        }),
      };
    }

    const allStoresForCandidates = await ShopifyStore.findAll({
      where: {
        user_id: { [Op.in]: candidateUserIds },
        uninstalled_at: null,
      },
      order: [
        ["user_id", "ASC"],
        ["installed_at", "DESC"],
        ["createdAt", "DESC"],
      ],
      raw: true,
    });

    const storesByUserId = new Map();
    allStoresForCandidates.forEach((row) => {
      const userId = String(row?.user_id || "").trim();
      if (!userId) return;
      const list = storesByUserId.get(userId) || [];
      list.push(row);
      storesByUserId.set(userId, list);
    });

    const adminControlByUserId = await getShopifyAdminControlByUserId();

    const groupedRows = [];
    storesByUserId.forEach((stores, userId) => {
      if (!stores.length) return;
      const adminControl = adminControlByUserId.get(userId) || {
        adminDisabled: false,
        disabledStoreIds: new Set(),
      };
      const disabledStoreIds =
        adminControl.disabledStoreIds instanceof Set
          ? adminControl.disabledStoreIds
          : new Set();
      const eligibleStores = adminControl.adminDisabled
        ? []
        : stores.filter(
            (store) =>
              !disabledStoreIds.has(String(store?.storeId || "").trim()),
          );
      const activeStore = eligibleStores[0] || null;
      const primaryStore = activeStore || stores[0];
      const totalStores = stores.length;
      const activeStoreCount = eligibleStores.length;
      const hasActiveStore = activeStoreCount > 0;

      if (statusFilter === "active" && !hasActiveStore) return;
      if (statusFilter === "inactive" && hasActiveStore) return;

      groupedRows.push({
        user_id: userId,
        primary_store: primaryStore,
        active_store: activeStore,
        total_stores: totalStores,
        active_store_count: activeStoreCount,
        has_active_store: hasActiveStore,
        admin_disabled: Boolean(adminControl.adminDisabled),
        connected_at: primaryStore?.installed_at || primaryStore?.createdAt || null,
      });
    });

    groupedRows.sort((a, b) => {
      if (a.has_active_store !== b.has_active_store) {
        return a.has_active_store ? -1 : 1;
      }
      const aTime = a.connected_at ? new Date(a.connected_at).getTime() : 0;
      const bTime = b.connected_at ? new Date(b.connected_at).getTime() : 0;
      return bTime - aTime;
    });

    const totalDropshippers = groupedRows.length;
    const pagedRows = groupedRows.slice(
      pagination.offset,
      pagination.offset + pagination.limit,
    );

    const pageUserIds = pagedRows.map((row) => row.user_id);
    const filteredUserIds = groupedRows.map((row) => row.user_id);

    const [
      users,
      resellerRows,
      pageMetricsByUserId,
      summaryMetricsByUserId,
    ] = await Promise.all([
      pageUserIds.length
        ? User.findAll({
            where: {
              user_id: { [Op.in]: pageUserIds },
              role: "RESELLER",
            },
            attributes: ["user_id", "name", "email", "phone_number", "status"],
            raw: true,
          })
        : [],
      pageUserIds.length
        ? Reseller.findAll({
            where: { user_id: { [Op.in]: pageUserIds } },
            attributes: ["user_id", "status", "updatedAt", "createdAt"],
            order: [
              ["user_id", "ASC"],
              ["updatedAt", "DESC"],
              ["createdAt", "DESC"],
            ],
            raw: true,
          })
        : [],
      fetchShopifyMetricsByUser(pageUserIds, windows),
      fetchShopifyMetricsByUser(filteredUserIds, windows),
    ]);

    const userById = new Map(users.map((row) => [String(row.user_id), row]));
    const resellerStatusByUserId = buildResellerStatusByUserId(resellerRows);

    const data = pagedRows.map((entry) => {
      const userId = entry.user_id;
      const user = userById.get(userId) || null;
      const resellerStatus = resellerStatusByUserId.get(userId) || "active";
      const metrics = pageMetricsByUserId.get(userId) || {
        total_products: 0,
        total_orders: 0,
        today_orders: 0,
        orders_7d: 0,
        revenue: 0,
      };
      const primaryStore = entry.primary_store || null;
      const activeStore = entry.active_store || null;
      const adminDisabled = Boolean(entry.admin_disabled);
      const effectiveActive = entry.has_active_store && !adminDisabled;

      return {
        store_id: activeStore?.storeId || primaryStore?.storeId || null,
        store_name: activeStore?.store_name || primaryStore?.store_name || null,
        store_url: activeStore?.store_url || primaryStore?.store_url || null,
        store_domain: normalizeStoreDomain(
          activeStore?.store_url || primaryStore?.store_url || "",
        ),
        connected_at:
          activeStore?.installed_at ||
          activeStore?.createdAt ||
          primaryStore?.installed_at ||
          primaryStore?.createdAt ||
          null,
        is_active: Boolean(effectiveActive),
        status: effectiveActive ? "active" : "inactive",
        active_store_id: activeStore?.storeId || null,
        active_store_name: activeStore?.store_name || null,
        active_store_url: activeStore?.store_url || null,
        total_stores_for_dropshipper: toNumberSafe(entry.total_stores),
        total_active_stores_for_dropshipper: toNumberSafe(entry.active_store_count),
        admin_shopify_disabled: adminDisabled,
        dropshipper: {
          user_id: userId,
          name: user?.name || null,
          email: user?.email || null,
          phone_number: user?.phone_number || null,
          user_status: user?.status || null,
          account_status: resellerStatus,
        },
        total_products: toNumberSafe(metrics.total_products),
        total_orders: toNumberSafe(metrics.total_orders),
        today_orders: toNumberSafe(metrics.today_orders),
        orders_7d: toNumberSafe(metrics.orders_7d),
        revenue: toNumberSafe(metrics.revenue),
      };
    });

    const totalStores = groupedRows.reduce(
      (sum, row) => sum + toNumberSafe(row.total_stores),
      0,
    );
    const activeStores = groupedRows.reduce(
      (sum, row) => sum + toNumberSafe(row.active_store_count),
      0,
    );
    const activeDropshippers = groupedRows.reduce(
      (sum, row) => sum + (row.has_active_store ? 1 : 0),
      0,
    );
    const summaryAggregates = aggregateShopifySummary(
      filteredUserIds,
      summaryMetricsByUserId,
    );

    return {
      success: true,
      data,
      count: totalDropshippers,
      summary: {
        stores: totalStores,
        active: activeStores,
        inactive: Math.max(0, totalStores - activeStores),
        dropshippers: totalDropshippers,
        active_dropshippers: activeDropshippers,
        inactive_dropshippers: Math.max(0, totalDropshippers - activeDropshippers),
        products_listed: summaryAggregates.products_listed,
        orders_all_time: summaryAggregates.orders_all_time,
        orders_7d: summaryAggregates.orders_7d,
        orders_today: summaryAggregates.orders_today,
        revenue: summaryAggregates.revenue,
      },
      pagination: buildPaginationMeta({
        page: pagination.page,
        limit: pagination.limit,
        totalItems: totalDropshippers,
      }),
    };
  } catch (error) {
    console.error("Error fetching admin Shopify stores:", error);
    return { success: false, message: error.message };
  }
};

export const getAdminShopifyStoreDetail = async (req) => {
  try {
    const storeId = String(req?.params?.store_id || "").trim();
    if (!storeId) {
      return { success: false, message: "store_id is required" };
    }

    const store = await ShopifyStore.findOne({
      where: {
        storeId,
        uninstalled_at: null,
      },
    });

    if (!store) {
      return { success: false, message: "Shopify store not found" };
    }

    const storePlain = toPlainRow(store);
    const userId = String(storePlain.user_id || "").trim();
    const selectedStoreId = String(storePlain.storeId || "").trim();
    const windows = getShopifyIstWindows();

    const [
      user,
      resellerRows,
      userStores,
      adminControlByUserId,
      storeScopedProductRows,
      storeScopedOrderRows,
    ] = await Promise.all([
      User.findOne({
        where: { user_id: userId, role: "RESELLER" },
        attributes: ["user_id", "name", "email", "phone_number", "status"],
        raw: true,
      }),
      Reseller.findAll({
        where: { user_id: userId },
        attributes: ["user_id", "status", "updatedAt", "createdAt"],
        order: [
          ["updatedAt", "DESC"],
          ["createdAt", "DESC"],
        ],
        raw: true,
      }),
      ShopifyStore.findAll({
        where: { user_id: userId, uninstalled_at: null },
        order: [
          ["installed_at", "DESC"],
          ["createdAt", "DESC"],
        ],
      }),
      getShopifyAdminControlByUserId(),
      DropshipperShopifyPrice.findAll({
        where: {
          user_id: userId,
          store_id: { [Op.ne]: null },
          shopify_product_id: { [Op.ne]: null },
        },
        attributes: [
          "store_id",
          [fn("COUNT", fn("DISTINCT", col("shopify_product_id"))), "total_products"],
        ],
        group: ["store_id"],
        raw: true,
      }),
      ShopifyOrder.sequelize.query(
        `
          SELECT
            so.store_id,
            COUNT(*)::int AS total_orders,
            COALESCE(SUM(COALESCE(so.total_price, 0)), 0)::numeric AS revenue,
            COUNT(*) FILTER (
              WHERE so.created_at >= :startOfTodayUtc
                AND so.created_at < :startOfTomorrowUtc
            )::int AS today_orders,
            COUNT(*) FILTER (
              WHERE so.created_at >= :startOf7DaysUtc
                AND so.created_at < :startOfTomorrowUtc
            )::int AS orders_7d
          FROM shopify_orders so
          WHERE so.dropshipper_id = :userId
            AND so.store_id IS NOT NULL
          GROUP BY so.store_id
        `,
        {
          replacements: {
            userId,
            startOfTodayUtc: windows.startOfTodayUtc,
            startOfTomorrowUtc: windows.startOfTomorrowUtc,
            startOf7DaysUtc: windows.startOf7DaysUtc,
          },
          type: QueryTypes.SELECT,
        },
      ),
    ]);

    const resellerStatusByUserId = buildResellerStatusByUserId(resellerRows);
    const accountStatus = resellerStatusByUserId.get(userId) || "active";
    const adminControl = adminControlByUserId.get(userId) || {
      adminDisabled: false,
      disabledStoreIds: new Set(),
    };
    const adminShopifyDisabled = Boolean(adminControl.adminDisabled);
    const disabledStoreIds =
      adminControl.disabledStoreIds instanceof Set
        ? adminControl.disabledStoreIds
        : new Set();
    const defaultStoreMetrics = () => ({
      total_products: 0,
      total_orders: 0,
      today_orders: 0,
      orders_7d: 0,
      revenue: 0,
    });

    const storeMetricsByStoreId = new Map();
    userStores.forEach((userStoreRow) => {
      const plain = toPlainRow(userStoreRow);
      const currentStoreId = String(plain?.storeId || "").trim();
      if (!currentStoreId) return;
      storeMetricsByStoreId.set(currentStoreId, defaultStoreMetrics());
    });

    storeScopedProductRows.forEach((row) => {
      const currentStoreId = String(row?.store_id || "").trim();
      if (!currentStoreId) return;
      const entry = storeMetricsByStoreId.get(currentStoreId) || defaultStoreMetrics();
      entry.total_products = toNumberSafe(row?.total_products);
      storeMetricsByStoreId.set(currentStoreId, entry);
    });

    storeScopedOrderRows.forEach((row) => {
      const currentStoreId = String(row?.store_id || "").trim();
      if (!currentStoreId) return;
      const entry = storeMetricsByStoreId.get(currentStoreId) || defaultStoreMetrics();
      entry.total_orders = toNumberSafe(row?.total_orders);
      entry.today_orders = toNumberSafe(row?.today_orders);
      entry.orders_7d = toNumberSafe(row?.orders_7d);
      entry.revenue = toNumberSafe(row?.revenue);
      storeMetricsByStoreId.set(currentStoreId, entry);
    });

    const selectedOrderWhere = {
      dropshipper_id: userId,
      store_id: selectedStoreId,
    };

    const selectedPushedWhere = {
      user_id: userId,
      store_id: selectedStoreId,
      shopify_product_id: { [Op.ne]: null },
    };
    const orderAggStoreClause = "AND so.store_id = :selectedStoreId";

    const [orders14d, pushedRows, orderProductAggRows, recentOrders] =
      await Promise.all([
        ShopifyOrder.findAll({
          where: {
            ...selectedOrderWhere,
            createdAt: {
              [Op.gte]: windows.startOf14DaysUtc,
              [Op.lt]: windows.startOfTomorrowUtc,
            },
          },
          attributes: ["order_id", "createdAt", "total_price"],
          raw: true,
        }),
        DropshipperShopifyPrice.findAll({
          where: selectedPushedWhere,
          attributes: [
            "store_id",
            "product_id",
            "shopify_product_id",
            "shopify_product_mrp",
            "createdAt",
            "updatedAt",
          ],
          order: [["updatedAt", "DESC"]],
          raw: true,
        }),
        ShopifyOrderItem.sequelize.query(
          `
            WITH base_orders AS (
              SELECT
                so.order_id,
                so.supplier_id,
                so.items_json
              FROM shopify_orders so
              WHERE so.dropshipper_id = :userId
                ${orderAggStoreClause}
            ),
            normalized_items AS (
              SELECT
                bo.order_id,
                NULLIF(soi.product_id::text, '') AS product_id,
                COALESCE(NULLIF(soi.supplier_id::text, ''), bo.supplier_id::text) AS supplier_id,
                COALESCE(
                  NULLIF(TRIM(soi.title), ''),
                  NULLIF(TRIM(soi.sku), ''),
                  'Untitled product'
                ) AS title,
                COALESCE(soi.quantity, 0)::numeric AS quantity,
                COALESCE(soi.price, 0)::numeric AS price
              FROM base_orders bo
              INNER JOIN shopify_order_items soi ON soi.order_id = bo.order_id

              UNION ALL

              SELECT
                bo.order_id,
                NULLIF(
                  COALESCE(
                    NULLIF(item.value->>'productId', ''),
                    NULLIF(item.value->>'product_id', '')
                  ),
                  ''
                ) AS product_id,
                COALESCE(
                  NULLIF(item.value->>'supplierId', ''),
                  NULLIF(item.value->>'supplier_id', ''),
                  bo.supplier_id::text
                ) AS supplier_id,
                COALESCE(
                  NULLIF(item.value->>'title', ''),
                  NULLIF(item.value->>'variantTitle', ''),
                  NULLIF(item.value->>'sku', ''),
                  'Untitled product'
                ) AS title,
                CASE
                  WHEN COALESCE(item.value->>'quantity', '') ~ '^-?[0-9]+([.][0-9]+)?$'
                    THEN (item.value->>'quantity')::numeric
                  ELSE 0
                END AS quantity,
                CASE
                  WHEN COALESCE(item.value->>'price', '') ~ '^-?[0-9]+([.][0-9]+)?$'
                    THEN (item.value->>'price')::numeric
                  ELSE 0
                END AS price
              FROM base_orders bo
              CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bo.items_json, '[]'::jsonb)) AS item(value)
              WHERE NOT EXISTS (
                SELECT 1
                FROM shopify_order_items soi
                WHERE soi.order_id = bo.order_id
              )
            )
            SELECT
              ni.product_id,
              NULLIF(ni.supplier_id, '') AS supplier_id,
              MAX(ni.title) AS title,
              COUNT(DISTINCT ni.order_id)::int AS order_count,
              COALESCE(SUM(ni.quantity), 0)::int AS quantity_sold,
              COALESCE(SUM(COALESCE(ni.quantity, 0) * COALESCE(ni.price, 0)), 0)::numeric AS revenue
            FROM normalized_items ni
            GROUP BY ni.product_id, ni.supplier_id
          `,
          {
            replacements: { userId, selectedStoreId },
            type: QueryTypes.SELECT,
          },
        ),
        ShopifyOrder.findAll({
          where: selectedOrderWhere,
          attributes: [
            "order_id",
            "shopify_order_name",
            "status",
            "payment_method",
            "total_price",
            "createdAt",
          ],
          order: [["createdAt", "DESC"]],
          limit: 100,
          raw: true,
        }),
      ]);

    const selectedStoreMetrics = {
      ...(storeMetricsByStoreId.get(selectedStoreId) || defaultStoreMetrics()),
    };

    const pushedByProductId = new Map();
    pushedRows.forEach((row) => {
      const productId = String(row?.product_id || "").trim();
      if (!productId) return;
      if (!pushedByProductId.has(productId)) {
        pushedByProductId.set(productId, row);
      }
    });
    const pushedProductIds = Array.from(pushedByProductId.keys());

    const productRows = pushedProductIds.length
      ? await Product.findAll({
          where: { product_id: { [Op.in]: pushedProductIds } },
          attributes: [
            "product_id",
            "title",
            "supplier_id",
            "approval_status",
            "lifecycle_status",
            "createdAt",
          ],
        })
      : [];

    const productById = new Map(
      productRows.map((row) => {
        const plain = toPlainRow(row);
        return [String(plain.product_id), plain];
      }),
    );

    const orderMetricsByProduct = new Map();
    const supplierIdsFromAgg = new Set();
    orderProductAggRows.forEach((row) => {
      const productId = String(row?.product_id || "").trim();
      if (!productId) return;

      const current = orderMetricsByProduct.get(productId) || {
        order_count: 0,
        quantity_sold: 0,
        revenue: 0,
        supplier_ids: new Set(),
        title: "",
      };

      current.order_count += toNumberSafe(row?.order_count);
      current.quantity_sold += toNumberSafe(row?.quantity_sold);
      current.revenue += toNumberSafe(row?.revenue);
      if (!current.title) {
        current.title = String(row?.title || "").trim();
      }

      const supplierId = String(row?.supplier_id || "").trim();
      if (supplierId) {
        current.supplier_ids.add(supplierId);
        supplierIdsFromAgg.add(supplierId);
      }

      orderMetricsByProduct.set(productId, current);
    });

    const productIdsForDisplay = Array.from(
      new Set([...pushedProductIds, ...Array.from(orderMetricsByProduct.keys())]),
    );

    const missingProductIds = productIdsForDisplay.filter(
      (productId) => !productById.has(productId),
    );
    if (missingProductIds.length > 0) {
      const missingProductRows = await Product.findAll({
        where: { product_id: { [Op.in]: missingProductIds } },
        attributes: [
          "product_id",
          "title",
          "supplier_id",
          "approval_status",
          "lifecycle_status",
          "createdAt",
        ],
      });

      missingProductRows.forEach((row) => {
        const plain = toPlainRow(row);
        const key = String(plain.product_id || "").trim();
        if (!key) return;
        productById.set(key, plain);
      });
    }

    const recentOrderIds = recentOrders
      .map((order) => String(order?.order_id || "").trim())
      .filter(Boolean);
    const recentOrderItems = await fetchShopifyOrderItemsByOrderIds(recentOrderIds);

    const supplierIdsFromRecentItems = new Set(
      recentOrderItems
        .map((item) => String(item?.supplier_id || "").trim())
        .filter(Boolean),
    );
    const supplierIdsFromProducts = new Set(
      productIdsForDisplay
        .map((productId) =>
          String(productById.get(productId)?.supplier_id || "").trim(),
        )
        .filter(Boolean),
    );
    const allSupplierIds = Array.from(
      new Set([
        ...supplierIdsFromAgg,
        ...supplierIdsFromRecentItems,
        ...supplierIdsFromProducts,
      ]),
    );
    const extraSuppliers = allSupplierIds.length
      ? await Supplier.findAll({
          where: { supplier_id: { [Op.in]: allSupplierIds } },
          attributes: ["supplier_id", "name", "email", "number"],
          raw: true,
        })
      : [];
    const supplierById = new Map(
      extraSuppliers.map((row) => [String(row.supplier_id), row]),
    );

    const products = productIdsForDisplay.map((productId) => {
      const pushed = pushedByProductId.get(productId) || null;
      const product = productById.get(productId) || null;
      const orderMetrics = orderMetricsByProduct.get(productId) || {
        order_count: 0,
        quantity_sold: 0,
        revenue: 0,
        supplier_ids: new Set(),
        title: "",
      };

      const productSupplierId = String(product?.supplier_id || "").trim();
      const fallbackSupplierId =
        productSupplierId || Array.from(orderMetrics.supplier_ids)[0] || "";
      const supplierFallback =
        (fallbackSupplierId && supplierById.get(fallbackSupplierId)) || null;

      return {
        product_id: productId,
        title:
          product?.title ||
          orderMetrics.title ||
          `Product ${productId.slice(0, 8)}`,
        supplier_id: fallbackSupplierId || null,
        supplier_name: supplierFallback?.name || null,
        supplier_email: supplierFallback?.email || null,
        supplier_phone: supplierFallback?.number || null,
        lifecycle_status: product?.lifecycle_status || null,
        approval_status: product?.approval_status || null,
        shopify_product_id: pushed?.shopify_product_id || null,
        pushed_at: pushed?.updatedAt || pushed?.createdAt || null,
        order_count: orderMetrics.order_count,
        quantity_sold: orderMetrics.quantity_sold,
        revenue: orderMetrics.revenue,
      };
    });

    products.sort((a, b) => {
      if (b.order_count !== a.order_count) return b.order_count - a.order_count;
      return String(a.title || "").localeCompare(String(b.title || ""));
    });

    const trendByKey = new Map(
      windows.dayWindows14.map((day) => [
        day.key,
        {
          date: day.label,
          day_key: day.key,
          orders: 0,
          revenue: 0,
        },
      ]),
    );
    orders14d.forEach((order) => {
      const dayKey = toIstDayKey(order?.createdAt);
      const bucket = trendByKey.get(dayKey);
      if (!bucket) return;
      bucket.orders += 1;
      bucket.revenue += toNumberSafe(order?.total_price);
    });
    const trend14d = windows.dayWindows14.map((day) => trendByKey.get(day.key));

    const recentItemsByOrderId = new Map();
    recentOrderItems.forEach((item) => {
      const orderId = String(item?.order_id || "").trim();
      if (!orderId) return;
      const list = recentItemsByOrderId.get(orderId) || [];
      list.push(item);
      recentItemsByOrderId.set(orderId, list);
    });

    const orders = recentOrders.map((order) => {
      const orderId = String(order?.order_id || "").trim();
      const items = recentItemsByOrderId.get(orderId) || [];

      const productNames = Array.from(
        new Set(
          items
            .map((item) => {
              const productId = String(item?.product_id || "").trim();
              if (!productId) return String(item?.title || "").trim();
              return (
                productById.get(productId)?.title ||
                String(item?.title || "").trim() ||
                `Product ${productId.slice(0, 8)}`
              );
            })
            .filter(Boolean),
        ),
      );
      const supplierNames = Array.from(
        new Set(
          items
            .map((item) => {
              const supplierId = String(item?.supplier_id || "").trim();
              if (!supplierId) return "";
              const supplierFromProduct =
                productById.get(String(item?.product_id || "").trim())?.supplier ||
                null;
              return supplierFromProduct?.name || supplierById.get(supplierId)?.name || "";
            })
            .filter(Boolean),
        ),
      );

      return {
        order_id: orderId,
        order_name: order?.shopify_order_name || null,
        status: order?.status || null,
        payment_method: order?.payment_method || null,
        total_price: toNumberSafe(order?.total_price),
        created_at: order?.createdAt || null,
        item_count: items.length,
        quantity_total: items.reduce(
          (sum, item) => sum + toNumberSafe(item?.quantity),
          0,
        ),
        products: productNames,
        suppliers: supplierNames,
      };
    });

    const storesForDropshipper = userStores.map((userStoreRow) => {
      const storeRow = toPlainRow(userStoreRow);
      const currentStoreId = String(storeRow.storeId || "").trim();
      const isEnabledForDropshipper =
        !adminShopifyDisabled && !disabledStoreIds.has(currentStoreId);

      const storeMetrics = {
        ...(storeMetricsByStoreId.get(currentStoreId) || defaultStoreMetrics()),
      };

      return {
        store_id: storeRow.storeId,
        store_name: storeRow.store_name,
        store_url: storeRow.store_url,
        store_domain: normalizeStoreDomain(storeRow.store_url),
        is_active: Boolean(isEnabledForDropshipper),
        is_selected: String(storeRow.storeId) === selectedStoreId,
        connected_at: storeRow.installed_at || storeRow.createdAt,
        total_products: toNumberSafe(storeMetrics.total_products),
        total_orders: toNumberSafe(storeMetrics.total_orders),
        revenue: toNumberSafe(storeMetrics.revenue),
      };
    });

    const activeStore =
      storesForDropshipper.find((row) => row.is_active) || null;
    const selectedStoreForDropshipper =
      storesForDropshipper.find((row) => row.is_selected) || null;

    return {
      success: true,
      data: {
        store: {
          store_id: storePlain.storeId,
          store_name: storePlain.store_name,
          store_url: storePlain.store_url,
          store_domain: normalizeStoreDomain(storePlain.store_url),
          is_active: Boolean(selectedStoreForDropshipper?.is_active),
          connected_at: storePlain.installed_at || storePlain.createdAt,
        },
        dropshipper: {
          user_id: userId,
          name: user?.name || null,
          email: user?.email || null,
          phone_number: user?.phone_number || null,
          user_status: user?.status || null,
          account_status: accountStatus,
          active_store_id: activeStore?.store_id || null,
          admin_shopify_disabled: adminShopifyDisabled,
        },
        overview: {
          total_products: toNumberSafe(selectedStoreMetrics.total_products),
          total_orders: toNumberSafe(selectedStoreMetrics.total_orders),
          today_orders: toNumberSafe(selectedStoreMetrics.today_orders),
          orders_7d: toNumberSafe(selectedStoreMetrics.orders_7d),
          revenue: toNumberSafe(selectedStoreMetrics.revenue),
          trend_14d: trend14d,
        },
        products: {
          total: products.length,
          rows: products,
        },
        orders: {
          total: toNumberSafe(selectedStoreMetrics.total_orders),
          rows: orders,
          by_product: products.map((product) => ({
            product_id: product.product_id,
            title: product.title,
            supplier_id: product.supplier_id,
            supplier_name: product.supplier_name,
            order_count: product.order_count,
            quantity_sold: product.quantity_sold,
            revenue: product.revenue,
          })),
        },
        stores_for_dropshipper: storesForDropshipper,
      },
    };
  } catch (error) {
    console.error("Error fetching admin Shopify store detail:", error);
    return { success: false, message: error.message };
  }
};

export const updateAdminShopifyStoreStatus = async (
  storeId,
  isActive,
  reason,
  actor = {},
) => {
  try {
    const normalizedStoreId = String(storeId || "").trim();
    if (!normalizedStoreId) {
      return { success: false, message: "store_id is required" };
    }
    if (typeof isActive !== "boolean") {
      return { success: false, message: "is_active must be true or false" };
    }
    const normalizedReason = normalizeShopifyStatusReason(reason);
    if (!isActive && !normalizedReason) {
      return {
        success: false,
        message: "reason is required when disabling Shopify store",
      };
    }

    const targetStore = await ShopifyStore.findOne({
      where: {
        storeId: normalizedStoreId,
        uninstalled_at: null,
      },
    });
    if (!targetStore) {
      return { success: false, message: "Shopify store not found" };
    }

    const userId = String(targetStore.user_id || "").trim();
    const actorId = String(actor?.adminUserId || actor?.userId || "").trim() || null;
    const actorName = String(actor?.adminName || actor?.name || "").trim() || null;
    const changedAt = new Date();

    const txnResult = await ShopifyStore.sequelize.transaction(
      async (transaction) => {
        await targetStore.update(
          {
            is_active: Boolean(isActive),
          },
          { transaction },
        );

        await syncUserShopifyDefaultsFromAdmin(userId, transaction);

        const existingDisabledStoreIds = await getShopifyDisabledStoreIdSetForUser(
          userId,
          transaction,
        );
        if (isActive) {
          existingDisabledStoreIds.delete(normalizedStoreId);
        } else {
          existingDisabledStoreIds.add(normalizedStoreId);
        }

        const totalStoreCount = await ShopifyStore.count({
          where: {
            user_id: userId,
            uninstalled_at: null,
          },
          transaction,
        });
        const hasEnabledStore = totalStoreCount > existingDisabledStoreIds.size;

        await setShopifyAdminDisabledForUser(
          userId,
          !hasEnabledStore,
          transaction,
          {
            storeId: normalizedStoreId,
            isActive: Boolean(isActive),
            reason: normalizedReason || null,
            changedAt: changedAt.toISOString(),
            changedBy: actorId,
            changedByName: actorName,
          },
        );

        const latestStore = await ShopifyStore.findOne({
          where: {
            storeId: normalizedStoreId,
          },
          transaction,
        });

        const storeLabel =
          latestStore?.store_name ||
          targetStore?.store_name ||
          "your Shopify store";
        const reasonText = normalizedReason ? ` Reason: ${normalizedReason}.` : "";
        await Notification.create(
          {
            user_id: userId,
            user_type: "RESELLER",
            title: isActive
              ? "Shopify Store Activated"
              : "Shopify Store Disabled",
            message: isActive
              ? `Admin has activated "${storeLabel}".${reasonText} You can resume Shopify sync and order operations.`
              : `Admin has disabled "${storeLabel}".${reasonText} Shopify sync and related operations are blocked until a store is activated again.`,
            type: "SYSTEM",
            reference_id: normalizedStoreId,
            reference_type: "SHOPIFY_STORE_STATUS",
            is_read: false,
          },
          { transaction },
        );

        return {
          updatedStore: latestStore,
          hasEnabledStore,
          changedAt,
        };
      },
    );

    const updatedStore = txnResult?.updatedStore || null;
    const hasEnabledStore = Boolean(txnResult?.hasEnabledStore);
    const appliedAt = txnResult?.changedAt || changedAt;
    const dropshipper = await User.findOne({
      where: { user_id: userId },
      attributes: ["user_id", "name", "email"],
      raw: true,
    });

    let emailSent = false;
    if (dropshipper?.email) {
      try {
        emailSent = Boolean(
          await notifyDropshipperShopifyStoreStatus({
            to: dropshipper.email,
            name: dropshipper.name,
          storeName: updatedStore?.store_name || targetStore?.store_name || null,
          storeUrl: updatedStore?.store_url || targetStore?.store_url || null,
          isActive: Boolean(isActive),
          reason: normalizedReason || null,
          changedAt: appliedAt,
          adminName: actorName,
        }),
        );
      } catch (emailError) {
        console.error(
          "Error sending Shopify status update email to dropshipper:",
          emailError,
        );
      }
    }

    return {
      success: true,
      message: isActive
        ? "Shopify store enabled successfully"
        : "Shopify store disabled successfully",
      data: {
        store_id: updatedStore?.storeId || normalizedStoreId,
        store_name: updatedStore?.store_name || null,
        store_url: updatedStore?.store_url || null,
        is_active: Boolean(updatedStore?.is_active),
        admin_shopify_disabled: !hasEnabledStore,
        connected_at: updatedStore?.installed_at || updatedStore?.createdAt || null,
        reason: normalizedReason || null,
        email_sent: emailSent,
      },
    };
  } catch (error) {
    console.error("Error updating admin Shopify store status:", error);
    return { success: false, message: error.message };
  }
};

export const getAllDropshipperKycVerifications = async (req) => {
  try {
    const pagination = parsePaginationParams(req, { defaultLimit: 5, maxLimit: 5 });
    const search = String(req?.query?.search || "").trim();
    const { data, totalCount, pagination: pageMeta } = await fetchAllDropshipperRows({
      page: pagination.page,
      limit: pagination.limit,
      maxLimit: 5,
      search,
      includeDocumentPayload: true,
    });

    return {
      success: true,
      message: "Dropshipper KYC verifications fetched successfully",
      count: totalCount,
      data,
      pagination: pageMeta,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const verifyDropshipperKyc = async (req) => {
  try {
    const userId = String(req.body?.user_id || "").trim();
    if (!userId) {
      return { success: false, message: "user_id is required" };
    }

    const user = await User.findOne({
      where: { user_id: userId, role: "RESELLER" },
    });
    if (!user) {
      return { success: false, message: "Dropshipper not found" };
    }

    const bankDetails = await reseller_bank_details.findOne({
      where: { user_id: userId },
    });

    if (!hasCompletedBankDetails(bankDetails)) {
      return {
        success: false,
        message: "Dropshipper has not submitted complete bank documents yet",
      };
    }

    const [kyc] = await DropshipperKyc.findOrCreate({
      where: { user_id: userId },
      defaults: {
        user_id: userId,
        status: "pending",
        submitted_at: new Date(),
      },
    });

    const reviewedAt = new Date();
    await kyc.update({
      status: "verified",
      rejection_reason: null,
      reviewed_at: reviewedAt,
      reviewed_by: req.user?.userId || null,
      submitted_at: kyc.submitted_at || new Date(),
    });

    try {
      await notifyDropshipperKycStatus({
        to: user.email,
        name: user.name,
        status: "verified",
      });
    } catch (emailError) {
      console.error(
        "Failed to send dropshipper KYC verified email:",
        emailError?.message || emailError,
      );
    }

    return {
      success: true,
      message: "Dropshipper KYC verified successfully",
      data: kyc,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const rejectDropshipperKyc = async (req) => {
  try {
    const userId = String(req.body?.user_id || "").trim();
    const rejectionReason = String(req.body?.rejection_reason || "").trim();

    if (!userId) {
      return { success: false, message: "user_id is required" };
    }
    if (!rejectionReason) {
      return { success: false, message: "rejection_reason is required" };
    }

    const user = await User.findOne({
      where: { user_id: userId, role: "RESELLER" },
    });
    if (!user) {
      return { success: false, message: "Dropshipper not found" };
    }

    const [kyc] = await DropshipperKyc.findOrCreate({
      where: { user_id: userId },
      defaults: {
        user_id: userId,
        status: "pending",
        submitted_at: new Date(),
      },
    });

    const reviewedAt = new Date();
    await kyc.update({
      status: "rejected",
      rejection_reason: rejectionReason,
      reviewed_at: reviewedAt,
      reviewed_by: req.user?.userId || null,
      submitted_at: kyc.submitted_at || new Date(),
    });

    try {
      await notifyDropshipperKycStatus({
        to: user.email,
        name: user.name,
        status: "rejected",
        rejectionReason,
      });
    } catch (emailError) {
      console.error(
        "Failed to send dropshipper KYC rejected email:",
        emailError?.message || emailError,
      );
    }

    return {
      success: true,
      message: "Dropshipper KYC rejected successfully",
      data: kyc,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};


export const getAllResellers = async (req) => {
  try {
    const pagination = parsePaginationParams(req, { defaultLimit: 5, maxLimit: 100 });
    const search = String(req?.query?.search || "").trim();
    const onlyVerified =
      String(req?.query?.only_verified || "")
        .trim()
        .toLowerCase() === "true";

    if (onlyVerified) {
      const full = await fetchAllDropshipperRows({
        page: 1,
        limit: 10000,
        maxLimit: 10000,
        search,
        includeDocumentPayload: false,
      });

      const verifiedRows = (full?.data || []).filter(
        (row) => String(row?.kyc_status || "").toLowerCase() === "verified",
      );
      const totalVerified = verifiedRows.length;
      const offset = (pagination.page - 1) * pagination.limit;
      const pagedVerified = verifiedRows.slice(offset, offset + pagination.limit);

      return {
        success: true,
        message: "Resellers fetched successfully",
        count: totalVerified,
        data: pagedVerified,
        pagination: buildPaginationMeta({
          page: pagination.page,
          limit: pagination.limit,
          totalItems: totalVerified,
        }),
      };
    }

    const { data, totalCount, pagination: pageMeta } = await fetchAllDropshipperRows({
      page: pagination.page,
      limit: pagination.limit,
      maxLimit: 100,
      search,
      includeDocumentPayload: false,
    });

    return {
      success: true,
      message: "Resellers fetched successfully",
      count: totalCount,
      data,
      pagination: pageMeta,
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

export const updateResellerStatus = async (reseller_id, status) => {
  // return res.json({ success: "inside admin function", reseller_id, status });
  try {
    if (!status || !["active", "blocked"].includes(status)) {
      return {
        success: false,
        message: "Invalid status. Use 'active' or 'blocked'",
      };
    }
    const targetId = String(reseller_id || "").trim();
    if (!targetId) {
      return { success: false, message: "Reseller id is required" };
    }

    let reseller = await Reseller.findByPk(targetId);
    if (!reseller) {
      reseller = await Reseller.findOne({
        where: { user_id: targetId },
        order: [["createdAt", "DESC"]],
      });
    }

    if (!reseller) {
      const user = await User.findOne({
        where: { user_id: targetId, role: "RESELLER" },
      });
      if (!user) {
        return { success: false, message: "Reseller not found" };
      }

      const [newReseller] = await Reseller.findOrCreate({
        where: { user_id: user.user_id },
        defaults: {
          user_id: user.user_id,
          status: "active",
        },
      });
      reseller = newReseller;
    }

    if (reseller.user_id) {
      await Reseller.update(
        { status },
        {
          where: { user_id: reseller.user_id },
        },
      );
      await reseller.reload();
      return { success: true, data: reseller };
    }

    await reseller.update({ status });
    return { success: true, data: reseller };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

// --- Super Admin Dashboard Stats ---
const IST_OFFSET_MINUTES = 330;
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;
const DASHBOARD_TIMEZONE = "Asia/Kolkata";
const NON_GMV_STATUSES = ["CANCELLED", "RTO"];
const DELIVERED_STATUSES = ["DELIVERED", "Delivered"];
const RTO_STATUSES = ["RTO"];
const ACTIONABLE_ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "Pending Payment",
  "Confirmed",
  "Pending_Manual_Verification",
];

const toNumber = (value) => Number(value || 0);
const round1 = (value) => Math.round(toNumber(value) * 10) / 10;

const percentageChange = (currentValue, previousValue) => {
  const current = toNumber(currentValue);
  const previous = toNumber(previousValue);

  if (previous <= 0) {
    return current > 0 ? 100 : 0;
  }
  return ((current - previous) / previous) * 100;
};

const ratioPercent = (part, whole) => {
  const denominator = toNumber(whole);
  if (denominator <= 0) return 0;
  return (toNumber(part) / denominator) * 100;
};

const toUtcFromIst = (istDate) => new Date(istDate.getTime() - IST_OFFSET_MS);

const toStatusBucket = (status = "") => {
  const normalized = String(status || "").trim();

  if (normalized === "DELIVERED" || normalized === "Delivered") {
    return "Delivered";
  }
  if (
    normalized === "SHIPPED" ||
    normalized === "Shipped" ||
    normalized === "OUT_FOR_DELIVERY"
  ) {
    return "Shipped";
  }
  if (normalized === "RTO") {
    return "RTO";
  }
  if (normalized === "CANCELLED") {
    return "Returned";
  }
  return "Confirmed";
};

const toShortCode = (value = "") =>
  String(value || "")
    .replace(/-/g, "")
    .slice(0, 6)
    .toUpperCase();

const formatLakh = (amount) => `\u20B9${(toNumber(amount) / 100000).toFixed(2)} L`;
const formatCurrency = (amount) =>
  `\u20B9${Math.round(toNumber(amount)).toLocaleString("en-IN")}`;

const normalizePaymentMethod = (value = "") => {
  const normalized = String(value || "").trim().toUpperCase();
  if (!normalized) return "NA";
  if (normalized.includes("COD") || normalized === "PENDING") return "COD";
  return "Prepaid";
};

const humanizeEntityType = (value = "") => {
  const normalized = String(value || "").toLowerCase();
  if (normalized === "supplier") return "Supplier";
  if (normalized === "seller" || normalized === "reseller") return "Dropshipper";
  return "Party";
};

const humanizeSnakeCase = (value = "") =>
  String(value || "")
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");

const extractCityLabel = (shippingAddress) => {
  if (!shippingAddress) return "India";

  let parsedAddress = shippingAddress;
  if (typeof parsedAddress === "string") {
    const trimmed = parsedAddress.trim();
    if (!trimmed) return "India";

    try {
      parsedAddress = JSON.parse(trimmed);
    } catch {
      const parts = trimmed
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length === 0) return "India";
      if (parts.length === 1) return parts[0];
      return parts[parts.length - 2] || parts[parts.length - 1] || "India";
    }
  }

  if (typeof parsedAddress === "object" && parsedAddress !== null) {
    const city =
      parsedAddress.city ||
      parsedAddress.town ||
      parsedAddress.district ||
      parsedAddress?.shippingAddress?.city;
    if (city) return String(city).trim();
    const state = parsedAddress.state || parsedAddress.province;
    if (state) return String(state).trim();
  }

  return "India";
};

const getIstWindows = (now = new Date()) => {
  const nowIst = new Date(now.getTime() + IST_OFFSET_MS);

  const startOfTodayIst = new Date(nowIst);
  startOfTodayIst.setHours(0, 0, 0, 0);

  const startOfTomorrowIst = new Date(startOfTodayIst);
  startOfTomorrowIst.setDate(startOfTomorrowIst.getDate() + 1);

  const startOfWeekIst = new Date(startOfTodayIst);
  startOfWeekIst.setDate(startOfWeekIst.getDate() - 6);

  const startOfPrevWeekIst = new Date(startOfWeekIst);
  startOfPrevWeekIst.setDate(startOfPrevWeekIst.getDate() - 7);
  const startOfThirtyDaysIst = new Date(startOfTodayIst);
  startOfThirtyDaysIst.setDate(startOfThirtyDaysIst.getDate() - 29);

  const startOfMonthIst = new Date(nowIst.getFullYear(), nowIst.getMonth(), 1);
  const startOfLastMonthIst = new Date(
    nowIst.getFullYear(),
    nowIst.getMonth() - 1,
    1
  );

  return {
    now,
    startOfTodayUtc: toUtcFromIst(startOfTodayIst),
    startOfTomorrowUtc: toUtcFromIst(startOfTomorrowIst),
    startOfWeekUtc: toUtcFromIst(startOfWeekIst),
    startOfPrevWeekUtc: toUtcFromIst(startOfPrevWeekIst),
    startOfThirtyDaysUtc: toUtcFromIst(startOfThirtyDaysIst),
    startOfMonthUtc: toUtcFromIst(startOfMonthIst),
    startOfLastMonthUtc: toUtcFromIst(startOfLastMonthIst),
  };
};

export const getDashboardStats = async () => {
  try {
    const cacheNow = Date.now();
    if (
      dashboardStatsCache.value &&
      dashboardStatsCache.expiresAt > cacheNow
    ) {
      return {
        success: true,
        data: dashboardStatsCache.value,
      };
    }

    const {
      now,
      startOfTodayUtc,
      startOfTomorrowUtc,
      startOfWeekUtc,
      startOfPrevWeekUtc,
      startOfThirtyDaysUtc,
      startOfMonthUtc,
      startOfLastMonthUtc,
    } = getIstWindows();

    const [
      totalOrders,
      ordersThisMonth,
      ordersLastMonth,
      pendingOrders,
      totalGmv,
      gmvThisMonth,
      totalSuppliers,
      activeSuppliers,
      totalDropshippers,
      activeDropshippers,
      totalProducts,
      liveProducts,
      pendingApprovals,
      approvedProductsAll,
      rejectedProductsAll,
      pendingPaymentOrders,
      gmvToday,
      gmvWeek,
      gmvPrevWeek,
      ordersWeek,
      ordersPrevWeek,
      platformRevenueWeek,
      platformRevenuePrevWeek,
      deliveredOrdersWeek,
      deliveredOrdersPrevWeek,
      rtoOrdersWeek,
      rtoOrdersPrevWeek,
      pendingPayoutCreatedWeek,
      pendingPayoutCreatedPrevWeek,
      activeSuppliersBeforeWeek,
      activeDropshippersBeforeWeek,
      pendingPayoutRows,
    ] = await Promise.all([
      // Orders
      Order.count({}),
      Order.count({
        where: {
          createdAt: { [Op.gte]: startOfMonthUtc, [Op.lt]: startOfTomorrowUtc },
        },
      }),
      Order.count({
        where: {
          createdAt: { [Op.gte]: startOfLastMonthUtc, [Op.lt]: startOfMonthUtc },
        },
      }),
      Order.count({
        where: {
          order_status: { [Op.in]: ACTIONABLE_ORDER_STATUSES },
        },
      }),
      // GMV (total revenue) - exclude cancelled / RTO
      Order.sum("total_payable", {
        where: { order_status: { [Op.notIn]: NON_GMV_STATUSES } },
      }),
      Order.sum("total_payable", {
        where: {
          createdAt: { [Op.gte]: startOfMonthUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.notIn]: NON_GMV_STATUSES },
        },
      }),
      // Suppliers
      Supplier.count({}),
      Supplier.count({ where: { account_status: "active" } }),
      // Dropshippers (Resellers)
      Reseller.count({}),
      Reseller.count({ where: { status: "active" } }),
      // Products
      Product.count({}),
      Product.count({
        where: { approval_status: "approved", lifecycle_status: "active" },
      }),
      Product.count({ where: { approval_status: "submitted" } }),
      Product.count({ where: { approval_status: "approved" } }),
      Product.count({ where: { approval_status: "rejected" } }),
      // Pending payment review
      Order.count({ where: { payment_status: "PROOF_SUBMITTED" } }),
      // KPI windows
      Order.sum("total_payable", {
        where: {
          createdAt: { [Op.gte]: startOfTodayUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.notIn]: NON_GMV_STATUSES },
        },
      }),
      Order.sum("total_payable", {
        where: {
          createdAt: { [Op.gte]: startOfWeekUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.notIn]: NON_GMV_STATUSES },
        },
      }),
      Order.sum("total_payable", {
        where: {
          createdAt: { [Op.gte]: startOfPrevWeekUtc, [Op.lt]: startOfWeekUtc },
          order_status: { [Op.notIn]: NON_GMV_STATUSES },
        },
      }),
      Order.count({
        where: {
          createdAt: { [Op.gte]: startOfWeekUtc, [Op.lt]: startOfTomorrowUtc },
        },
      }),
      Order.count({
        where: {
          createdAt: { [Op.gte]: startOfPrevWeekUtc, [Op.lt]: startOfWeekUtc },
        },
      }),
      Order.sum("platform_total_margin", {
        where: {
          createdAt: { [Op.gte]: startOfWeekUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.notIn]: NON_GMV_STATUSES },
        },
      }),
      Order.sum("platform_total_margin", {
        where: {
          createdAt: { [Op.gte]: startOfPrevWeekUtc, [Op.lt]: startOfWeekUtc },
          order_status: { [Op.notIn]: NON_GMV_STATUSES },
        },
      }),
      Order.count({
        where: {
          createdAt: { [Op.gte]: startOfWeekUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.in]: DELIVERED_STATUSES },
        },
      }),
      Order.count({
        where: {
          createdAt: { [Op.gte]: startOfPrevWeekUtc, [Op.lt]: startOfWeekUtc },
          order_status: { [Op.in]: DELIVERED_STATUSES },
        },
      }),
      Order.count({
        where: {
          createdAt: { [Op.gte]: startOfWeekUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.in]: RTO_STATUSES },
        },
      }),
      Order.count({
        where: {
          createdAt: { [Op.gte]: startOfPrevWeekUtc, [Op.lt]: startOfWeekUtc },
          order_status: { [Op.in]: RTO_STATUSES },
        },
      }),
      Settlement.sum("amount", {
        where: {
          settlement_status: { [Op.in]: ["pending", "processing"] },
          createdAt: { [Op.gte]: startOfWeekUtc, [Op.lt]: startOfTomorrowUtc },
        },
      }),
      Settlement.sum("amount", {
        where: {
          settlement_status: { [Op.in]: ["pending", "processing"] },
          createdAt: { [Op.gte]: startOfPrevWeekUtc, [Op.lt]: startOfWeekUtc },
        },
      }),
      Supplier.count({
        where: {
          account_status: "active",
          createdAt: { [Op.lt]: startOfWeekUtc },
        },
      }),
      Reseller.count({
        where: {
          status: "active",
          createdAt: { [Op.lt]: startOfWeekUtc },
        },
      }),
      Settlement.findAll({
        where: { settlement_status: { [Op.in]: ["pending", "processing"] } },
        attributes: ["entity_type", "entity_id", "amount"],
        raw: true,
      }),
    ]);

    const totalGmvSafe = toNumber(totalGmv);
    const gmvThisMonthSafe = toNumber(gmvThisMonth);
    const gmvTodaySafe = toNumber(gmvToday);
    const gmvWeekSafe = toNumber(gmvWeek);
    const platformRevenueWeekSafe = toNumber(platformRevenueWeek);
    const pendingPayoutAmount = pendingPayoutRows.reduce(
      (sum, row) => sum + toNumber(row.amount),
      0
    );
    const pendingPayoutPartyCount = new Set(
      pendingPayoutRows.map((row) => `${row.entity_type}:${row.entity_id}`)
    ).size;
    const deliveredPercentWeek = ratioPercent(deliveredOrdersWeek, ordersWeek);
    const deliveredPercentPrevWeek = ratioPercent(
      deliveredOrdersPrevWeek,
      ordersPrevWeek
    );
    const rtoPercentWeek = ratioPercent(rtoOrdersWeek, ordersWeek);
    const rtoPercentPrevWeek = ratioPercent(rtoOrdersPrevWeek, ordersPrevWeek);

    const gmv7dWindows = [];
    for (let i = 6; i >= 0; i -= 1) {
      const startUtc = new Date(startOfTodayUtc);
      startUtc.setUTCDate(startUtc.getUTCDate() - i);

      const endUtc = new Date(startUtc);
      endUtc.setUTCDate(endUtc.getUTCDate() + 1);

      gmv7dWindows.push({
        label: startUtc.toLocaleDateString("en-IN", {
          timeZone: DASHBOARD_TIMEZONE,
          weekday: "short",
        }),
        startUtc,
        endUtc,
      });
    }

    const [gmv7dRaw, statusRows30d, productReviewRowsRaw, topSupplierProductRowsRaw] =
      await Promise.all([
      Promise.all(
        gmv7dWindows.map((win) =>
          Order.sum("total_payable", {
            where: {
              createdAt: { [Op.gte]: win.startUtc, [Op.lt]: win.endUtc },
              order_status: { [Op.notIn]: NON_GMV_STATUSES },
            },
          })
        )
      ),
      Order.findAll({
        where: {
          createdAt: { [Op.gte]: startOfThirtyDaysUtc, [Op.lt]: startOfTomorrowUtc },
        },
        attributes: [
          "order_status",
          [Order.sequelize.fn("COUNT", Order.sequelize.col("order_id")), "count"],
        ],
        group: ["order_status"],
        raw: true,
      }),
      Product.sequelize.query(
        `
          SELECT
            TO_CHAR(("created_at" AT TIME ZONE '${DASHBOARD_TIMEZONE}'), 'YYYY-MM-DD') AS day_ist,
            SUM(CASE WHEN "approval_status" = 'submitted' THEN 1 ELSE 0 END)::int AS submissions,
            SUM(CASE WHEN "approval_status" = 'approved' THEN 1 ELSE 0 END)::int AS approved,
            SUM(CASE WHEN "approval_status" = 'rejected' THEN 1 ELSE 0 END)::int AS rejected
          FROM "products"
          WHERE "created_at" >= :startUtc AND "created_at" < :endUtc
          GROUP BY day_ist
        `,
        {
          replacements: {
            startUtc: gmv7dWindows[0].startUtc,
            endUtc: startOfTomorrowUtc,
          },
        }
      ),
      Product.sequelize.query(
        `
          SELECT
            "supplier_id",
            COUNT(*)::int AS total_products,
            SUM(CASE WHEN "approval_status" = 'approved' AND "lifecycle_status" = 'active' THEN 1 ELSE 0 END)::int AS live_products,
            SUM(CASE WHEN "approval_status" = 'submitted' THEN 1 ELSE 0 END)::int AS pending_products
          FROM "products"
          WHERE "supplier_id" IS NOT NULL
          GROUP BY "supplier_id"
          ORDER BY total_products DESC
          LIMIT 5
        `
      ),
    ]);

    const gmv7d = gmv7dWindows.map((win, index) => ({
      label: win.label,
      gmv: round1(toNumber(gmv7dRaw[index])),
    }));

    const toIstDateKey = (value) =>
      new Date(value).toLocaleDateString("en-CA", {
        timeZone: DASHBOARD_TIMEZONE,
      });

    const productReviewRows = Array.isArray(productReviewRowsRaw?.[0])
      ? productReviewRowsRaw[0]
      : [];
    const productReviewByDay = new Map(
      productReviewRows.map((row) => [
        String(row.day_ist),
        {
          submissions: toNumber(row.submissions),
          approved: toNumber(row.approved),
          rejected: toNumber(row.rejected),
        },
      ])
    );

    const productReview7d = gmv7dWindows.map((win) => {
      const dayKey = toIstDateKey(win.startUtc);
      const hit = productReviewByDay.get(dayKey);
      return {
        label: win.label,
        submissions: hit?.submissions || 0,
        approved: hit?.approved || 0,
        rejected: hit?.rejected || 0,
      };
    });

    const topSupplierProductRows = Array.isArray(topSupplierProductRowsRaw?.[0])
      ? topSupplierProductRowsRaw[0]
      : [];
    const topSupplierIds = topSupplierProductRows
      .map((row) => row?.supplier_id)
      .filter(Boolean);
    const topSupplierNameRows = topSupplierIds.length
      ? await Supplier.findAll({
          where: { supplier_id: topSupplierIds },
          attributes: ["supplier_id", "name", "account_status"],
          raw: true,
        })
      : [];
    const topSupplierNameById = Object.fromEntries(
      topSupplierNameRows.map((row) => [
        row.supplier_id,
        row.name || `Supplier ${toShortCode(row.supplier_id)}`,
      ])
    );
    const topSuppliersByProducts = topSupplierProductRows.map((row) => {
      const supplierId = String(row?.supplier_id || "");
      const liveCount = toNumber(row?.live_products);
      const pendingCount = toNumber(row?.pending_products);
      return {
        supplier_id: supplierId,
        supplier_name:
          topSupplierNameById[supplierId] || `Supplier ${toShortCode(supplierId)}`,
        total_products: toNumber(row?.total_products),
        live_products: liveCount,
        pending_products: pendingCount,
        status: liveCount > 0 ? "Active" : "Pending",
      };
    });

    const statusBuckets = {
      Delivered: 0,
      Shipped: 0,
      Confirmed: 0,
      RTO: 0,
      Returned: 0,
    };

    for (const row of statusRows30d) {
      const bucket = toStatusBucket(row.order_status);
      statusBuckets[bucket] += toNumber(row.count);
    }

    const orderStatus30d = Object.entries(statusBuckets).map(
      ([status, count]) => ({
        status,
        count,
      })
    );
    const orderStatus30dTotal = orderStatus30d.reduce(
      (sum, item) => sum + item.count,
      0
    );

    const cashflowWindows = Array.from({ length: 4 }, (_, idx) => {
      const weeksAgo = 3 - idx;
      const startUtc = new Date(startOfWeekUtc);
      startUtc.setUTCDate(startUtc.getUTCDate() - weeksAgo * 7);
      const endUtc = new Date(startUtc);
      endUtc.setUTCDate(endUtc.getUTCDate() + 7);

      return {
        label: `W${idx + 1}`,
        startUtc,
        endUtc,
      };
    });

    const [
      platformLedgerRows,
      inflowFallbackRaw,
      outflowFallbackRaw,
      supplierOutflowRaw,
    ] =
      await Promise.all([
        LedgerEntry.findAll({
          where: {
            entity_type: "platform",
            createdAt: {
              [Op.gte]: cashflowWindows[0].startUtc,
              [Op.lt]: cashflowWindows[cashflowWindows.length - 1].endUtc,
            },
          },
          attributes: ["transaction_type", "amount", "createdAt"],
          raw: true,
        }),
        Promise.all(
          cashflowWindows.map((window) =>
            Order.sum("total_payable", {
              where: {
                createdAt: { [Op.gte]: window.startUtc, [Op.lt]: window.endUtc },
                order_status: { [Op.notIn]: NON_GMV_STATUSES },
              },
            })
          )
        ),
        Promise.all(
          cashflowWindows.map((window) =>
            Settlement.sum("amount", {
              where: {
                settlement_status: { [Op.in]: ["pending", "processing", "completed"] },
                createdAt: { [Op.gte]: window.startUtc, [Op.lt]: window.endUtc },
              },
            })
          )
        ),
        Promise.all(
          cashflowWindows.map((window) =>
            Order.sum("supplier_payout_amount", {
              where: {
                createdAt: { [Op.gte]: window.startUtc, [Op.lt]: window.endUtc },
                order_status: { [Op.notIn]: NON_GMV_STATUSES },
              },
            })
          )
        ),
      ]);

    const ledgerByWeek = cashflowWindows.map(() => ({
      inflow: 0,
      outflow: 0,
    }));

    for (const row of platformLedgerRows) {
      const createdAt = new Date(row.createdAt);
      const idx = cashflowWindows.findIndex(
        (window) => createdAt >= window.startUtc && createdAt < window.endUtc
      );
      if (idx < 0) continue;

      const amount = toNumber(row.amount);
      if (String(row.transaction_type).toLowerCase() === "credit") {
        ledgerByWeek[idx].inflow += amount;
      } else {
        ledgerByWeek[idx].outflow += amount;
      }
    }

    const cashflowWeekly = cashflowWindows.map((window, index) => {
      const inflowFallback = round1(toNumber(inflowFallbackRaw[index]));
      const outflowFallback = round1(
        Math.max(
          toNumber(outflowFallbackRaw[index]),
          toNumber(supplierOutflowRaw[index])
        )
      );
      const ledgerInflow = round1(ledgerByWeek[index].inflow);
      const ledgerOutflow = round1(ledgerByWeek[index].outflow);

      return {
        label: window.label,
        inflow: ledgerInflow > 0 ? ledgerInflow : inflowFallback,
        outflow: ledgerOutflow > 0 ? ledgerOutflow : outflowFallback,
        start_ist: window.startUtc.toLocaleDateString("en-IN", {
          timeZone: DASHBOARD_TIMEZONE,
        }),
        end_ist: new Date(window.endUtc.getTime() - 1).toLocaleDateString(
          "en-IN",
          {
            timeZone: DASHBOARD_TIMEZONE,
          }
        ),
      };
    });

    const activityWindowStartUtc = new Date(now.getTime() - 72 * 60 * 60 * 1000);

    const [
      recentOrders,
      recentDeliveredOrders,
      recentRtoOrders,
      recentSettlements,
      recentResellerSignups,
      pendingDispatchBySupplier,
      recentNdrCases,
    ] = await Promise.all([
      Order.findAll({
        where: {
          createdAt: { [Op.gte]: activityWindowStartUtc, [Op.lt]: startOfTomorrowUtc },
        },
        order: [["createdAt", "DESC"]],
        limit: 12,
        attributes: [
          "order_id",
          "supplier_id",
          "shipping_address",
          "total_payable",
          "payment_method",
          "createdAt",
          "order_status",
        ],
        raw: true,
      }),
      Order.findAll({
        where: {
          updatedAt: { [Op.gte]: activityWindowStartUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.in]: DELIVERED_STATUSES },
        },
        order: [["updatedAt", "DESC"]],
        limit: 8,
        attributes: [
          "order_id",
          "supplier_id",
          "shipping_address",
          "total_payable",
          "payment_method",
          "updatedAt",
        ],
        raw: true,
      }),
      Order.findAll({
        where: {
          updatedAt: { [Op.gte]: activityWindowStartUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.in]: RTO_STATUSES },
        },
        order: [["updatedAt", "DESC"]],
        limit: 8,
        attributes: ["order_id", "supplier_id", "total_payable", "updatedAt"],
        raw: true,
      }),
      Settlement.findAll({
        where: {
          updatedAt: { [Op.gte]: activityWindowStartUtc, [Op.lt]: startOfTomorrowUtc },
        },
        order: [["updatedAt", "DESC"]],
        limit: 12,
        attributes: [
          "settlement_id",
          "entity_type",
          "entity_id",
          "amount",
          "settlement_status",
          "createdAt",
          "updatedAt",
        ],
        raw: true,
      }),
      User.findAll({
        where: {
          role: "RESELLER",
          createdAt: { [Op.gte]: startOfThirtyDaysUtc, [Op.lt]: startOfTomorrowUtc },
        },
        order: [["createdAt", "DESC"]],
        limit: 10,
        attributes: ["user_id", "name", "status", "createdAt"],
        raw: true,
      }),
      Order.findAll({
        where: {
          supplier_id: { [Op.ne]: null },
          createdAt: { [Op.gte]: startOfTodayUtc, [Op.lt]: startOfTomorrowUtc },
          order_status: { [Op.in]: ACTIONABLE_ORDER_STATUSES },
        },
        attributes: [
          "supplier_id",
          [Order.sequelize.fn("COUNT", Order.sequelize.col("order_id")), "miss_count"],
        ],
        group: ["supplier_id"],
        raw: true,
      }),
      NdrCase.findAll({
        where: {
          updatedAt: { [Op.gte]: activityWindowStartUtc, [Op.lt]: startOfTomorrowUtc },
        },
        order: [["updatedAt", "DESC"]],
        limit: 8,
        attributes: ["ndr_id", "reason", "status", "updatedAt"],
        raw: true,
      }),
    ]);

    const supplierIds = [
      ...new Set(
        [
          ...recentOrders.map((row) => row.supplier_id),
          ...recentDeliveredOrders.map((row) => row.supplier_id),
          ...recentRtoOrders.map((row) => row.supplier_id),
          ...pendingDispatchBySupplier.map((row) => row.supplier_id),
          ...recentSettlements
            .filter((row) => row.entity_type === "supplier")
            .map((row) => row.entity_id),
        ].filter(Boolean)
      ),
    ];

    const resellerIds = [
      ...new Set(
        recentSettlements
          .filter((row) => row.entity_type === "seller")
          .map((row) => row.entity_id)
          .filter(Boolean)
      ),
    ];

    const [supplierRows, resellerRows] = await Promise.all([
      supplierIds.length
        ? Supplier.findAll({
            where: { supplier_id: supplierIds },
            attributes: ["supplier_id", "name"],
            raw: true,
          })
        : Promise.resolve([]),
      resellerIds.length
        ? Reseller.findAll({
            where: { reseller_id: resellerIds },
            attributes: ["reseller_id"],
            include: [{ model: User, as: "user", attributes: ["name"] }],
          })
        : Promise.resolve([]),
    ]);

    const supplierNameById = Object.fromEntries(
      supplierRows.map((row) => [row.supplier_id, row.name])
    );
    const resellerNameById = Object.fromEntries(
      resellerRows.map((row) => [row.reseller_id, row.user?.name || "Dropshipper"])
    );

    const pendingSupplierPayoutRows = pendingPayoutRows.filter(
      (row) => row.entity_type === "supplier"
    );
    const pendingSupplierPayoutAmount = pendingSupplierPayoutRows.reduce(
      (sum, row) => sum + toNumber(row.amount),
      0
    );
    const pendingSupplierCount = new Set(
      pendingSupplierPayoutRows.map((row) => row.entity_id).filter(Boolean)
    ).size;

    const liveActivityRaw = [];

    for (const order of recentOrders.slice(0, 10)) {
      const cityLabel = extractCityLabel(order.shipping_address);
      liveActivityRaw.push({
        id: `ord-new-${order.order_id}`,
        code: "ORD",
        title: `New order #${toShortCode(order.order_id)}`,
        subtitle: `${formatCurrency(order.total_payable)} - ${normalizePaymentMethod(
          order.payment_method
        )} - ${cityLabel}`,
        occurred_at: order.createdAt,
      });
    }

    for (const order of recentDeliveredOrders.slice(0, 6)) {
      const cityLabel = extractCityLabel(order.shipping_address);
      liveActivityRaw.push({
        id: `ord-del-${order.order_id}`,
        code: "ORD",
        title: `Order #${toShortCode(order.order_id)} delivered`,
        subtitle: `${cityLabel} - ${formatCurrency(order.total_payable)} - ${normalizePaymentMethod(
          order.payment_method
        )}`,
        occurred_at: order.updatedAt,
      });
    }

    for (const order of recentRtoOrders.slice(0, 5)) {
      const supplierName = supplierNameById[order.supplier_id] || "Store";
      liveActivityRaw.push({
        id: `ord-rto-${order.order_id}`,
        code: "ALT",
        title: `High RTO flagged: ${supplierName}`,
        subtitle: `Order #${toShortCode(order.order_id)} - ${formatCurrency(
          order.total_payable
        )}`,
        occurred_at: order.updatedAt,
      });
    }

    for (const row of pendingDispatchBySupplier) {
      const missCount = toNumber(row.miss_count);
      if (missCount < 2) continue;

      const supplierName = supplierNameById[row.supplier_id] || "Supplier";
      liveActivityRaw.push({
        id: `sla-${row.supplier_id}`,
        code: "ALT",
        title: `SLA breach: ${supplierName}`,
        subtitle: `${missCount} dispatch SLA misses today`,
        occurred_at: now.toISOString(),
      });
    }

    for (const payout of recentSettlements.slice(0, 10)) {
      const status = String(payout.settlement_status || "pending").toLowerCase();
      const entityName =
        payout.entity_type === "supplier"
          ? supplierNameById[payout.entity_id] || "Supplier"
          : payout.entity_type === "seller"
          ? resellerNameById[payout.entity_id] || "Dropshipper"
          : humanizeEntityType(payout.entity_type);

      liveActivityRaw.push({
        id: `pay-${payout.settlement_id}`,
        code: status === "failed" ? "ALT" : "PAY",
        title:
          status === "completed"
            ? `Payout released to ${entityName}`
            : status === "processing"
            ? `Payout processing for ${entityName}`
            : status === "failed"
            ? `Payout failed for ${entityName}`
            : `${humanizeEntityType(payout.entity_type)} payout queued`,
        subtitle: `${formatCurrency(payout.amount)} - ${status} cycle`,
        occurred_at: payout.updatedAt,
      });
    }

    for (const signup of recentResellerSignups.slice(0, 6)) {
      liveActivityRaw.push({
        id: `usr-${signup.user_id}`,
        code: "USR",
        title: `Dropshipper signup: ${signup.name || toShortCode(signup.user_id)}`,
        subtitle:
          String(signup.status || "ACTIVE").toUpperCase() === "ACTIVE"
            ? "Account activated"
            : "KYC pending review",
        occurred_at: signup.createdAt,
      });
    }

    for (const ndr of recentNdrCases.slice(0, 4)) {
      liveActivityRaw.push({
        id: `tkt-${ndr.ndr_id}`,
        code: "TKT",
        title: `Ticket #${toShortCode(ndr.ndr_id)} escalated`,
        subtitle: `${humanizeSnakeCase(ndr.reason)} - ${humanizeSnakeCase(
          ndr.status
        )}`,
        occurred_at: ndr.updatedAt,
      });
    }

    if (pendingSupplierPayoutAmount > 0 && pendingSupplierCount > 0) {
      liveActivityRaw.push({
        id: "pay-pending-suppliers",
        code: "PAY",
        title: "Supplier payout queued",
        subtitle: `${formatLakh(pendingSupplierPayoutAmount)} - ${pendingSupplierCount} suppliers`,
        occurred_at: now.toISOString(),
      });
    }

    const liveActivity = liveActivityRaw
      .filter((item) => item.occurred_at)
      .sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at))
      .slice(0, 20);
    const approvedProductsSafe = toNumber(approvedProductsAll);
    const rejectedProductsSafe = toNumber(rejectedProductsAll);
    const reviewedProductsTotal = approvedProductsSafe + rejectedProductsSafe;
    const reviewedRejectionPercent =
      reviewedProductsTotal > 0
        ? round1((rejectedProductsSafe / reviewedProductsTotal) * 100)
        : 0;

    const orderGrowth =
      ordersLastMonth > 0
        ? (((ordersThisMonth - ordersLastMonth) / ordersLastMonth) * 100).toFixed(1)
        : ordersThisMonth > 0
        ? "100.0"
        : "0.0";

    const responseData = {
        orders: {
          total: totalOrders,
          this_month: ordersThisMonth,
          last_month: ordersLastMonth,
          growth_percent: Number(orderGrowth),
          pending: pendingOrders,
          pending_payment_review: pendingPaymentOrders,
        },
        revenue: {
          total_gmv: totalGmvSafe,
          gmv_this_month: gmvThisMonthSafe,
        },
        suppliers: {
          total: totalSuppliers,
          active: activeSuppliers,
        },
        dropshippers: {
          total: totalDropshippers,
          active: activeDropshippers,
        },
        products: {
          total: totalProducts,
          live: liveProducts,
          pending_approvals: pendingApprovals,
          approved_reviewed: approvedProductsSafe,
          rejected_reviewed: rejectedProductsSafe,
          reviewed_rejection_percent: reviewedRejectionPercent,
        },
        kpi: {
          gmv_today: gmvTodaySafe,
          gmv_week: gmvWeekSafe,
          gmv_week_growth_percent: round1(
            percentageChange(gmvWeekSafe, toNumber(gmvPrevWeek))
          ),
          total_orders_7d: toNumber(ordersWeek),
          total_orders_7d_growth_percent: round1(
            percentageChange(ordersWeek, ordersPrevWeek)
          ),
          platform_revenue_7d: platformRevenueWeekSafe,
          platform_revenue_7d_growth_percent: round1(
            percentageChange(platformRevenueWeekSafe, toNumber(platformRevenuePrevWeek))
          ),
          pending_payouts: pendingPayoutAmount,
          pending_payout_parties: pendingPayoutPartyCount,
          pending_payouts_growth_percent: round1(
            percentageChange(
              toNumber(pendingPayoutCreatedWeek),
              toNumber(pendingPayoutCreatedPrevWeek)
            )
          ),
          delivered_percent_7d: round1(deliveredPercentWeek),
          delivered_percent_7d_growth_percent: round1(
            deliveredPercentWeek - deliveredPercentPrevWeek
          ),
          rto_percent_7d: round1(rtoPercentWeek),
          rto_percent_7d_growth_percent: round1(
            rtoPercentWeek - rtoPercentPrevWeek
          ),
          active_dropshippers: toNumber(activeDropshippers),
          active_dropshippers_growth_percent: round1(
            percentageChange(activeDropshippers, activeDropshippersBeforeWeek)
          ),
          active_suppliers: toNumber(activeSuppliers),
          active_suppliers_growth_percent: round1(
            percentageChange(activeSuppliers, activeSuppliersBeforeWeek)
          ),
        },
        charts: {
          gmv_7d: gmv7d,
          product_review_7d: productReview7d,
          orders_status_30d: orderStatus30d,
          orders_status_30d_total: orderStatus30dTotal,
          cashflow_weekly: cashflowWeekly,
          live_activity: liveActivity,
        },
        leaderboards: {
          top_suppliers_by_products: topSuppliersByProducts,
        },
        generated_at_utc: now.toISOString(),
        generated_at_ist: now.toLocaleString("en-IN", {
          timeZone: DASHBOARD_TIMEZONE,
          hour12: true,
        }),
        timezone: DASHBOARD_TIMEZONE,
      };

    dashboardStatsCache = {
      value: responseData,
      expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS,
      inFlight: null,
    };

    return {
      success: true,
      data: responseData,
    };
  } catch (error) {
    console.error("Error fetching dashboard stats:", error);
    return { success: false, message: error.message };
  }
};

const ADMIN_ORDER_STATUS_FILTERS = new Set([
  "all",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
  "rto",
  "hold",
  "pending",
  "dispatched",
  "in_transit",
]);

const ADMIN_ORDER_PAYMENT_METHODS = new Set(["COD", "Prepaid"]);
const ADMIN_ORDER_PAYMENT_STATUSES = new Set([
  "pending",
  "cod_collected",
  "remitted",
  "settled",
  "refunded",
]);

const ADMIN_ORDER_SORT_FIELD_MAP = {
  created_at: "createdAt",
  updated_at: "updatedAt",
  total_price: "total_price",
  status: "status",
  payment_status: "payment_status",
  payment_method: "payment_method",
  order_name: "shopify_order_name",
};
const UUID_TEXT_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let orderHistoryOrderIdRefResolved = false;
let orderHistoryOrderIdSqlRef = null;

const resolveOrderHistoryOrderIdSqlRef = async () => {
  if (orderHistoryOrderIdRefResolved) {
    return orderHistoryOrderIdSqlRef;
  }

  orderHistoryOrderIdRefResolved = true;
  orderHistoryOrderIdSqlRef = null;

  try {
    const queryInterface = ShopifyOrder.sequelize.getQueryInterface();
    const definition = await queryInterface.describeTable(
      "shopify_order_status_history",
    );

    if (definition?.order_id) {
      orderHistoryOrderIdSqlRef = "h.order_id";
    } else if (definition?.orderId) {
      orderHistoryOrderIdSqlRef = 'h."orderId"';
    }
  } catch {
    orderHistoryOrderIdSqlRef = null;
  }

  return orderHistoryOrderIdSqlRef;
};

const buildRtoOrderIdSubquery = (historyOrderIdSqlRef) => {
  const queryParts = [
    `
      SELECT DISTINCT soi.order_id
      FROM shopify_order_items soi
      INNER JOIN ndr_cases n
        ON n.order_item_id = soi.item_id
      WHERE n.status = 'rto'
    `,
  ];

  if (historyOrderIdSqlRef) {
    queryParts.push(`
      SELECT DISTINCT ${historyOrderIdSqlRef}
      FROM shopify_order_status_history h
      WHERE h.status IN ('rto_initiated', 'rto_delivered')
    `);
  }

  queryParts.push(`
    SELECT DISTINCT so.order_id
    FROM ledger_entries le
    INNER JOIN shopify_orders so ON so.order_id = le.reference_id
    WHERE le.entity_type = 'reseller'
      AND le.reference_type = 'rto'
      AND le.transaction_type = 'debit'
      AND so.status = 'Cancelled'
      AND COALESCE(le.description, '') ILIKE 'RTO charge (INR %'
  `);

  return `(${queryParts.join("\nUNION\n")})`;
};

const normalizeAdminOrderStatusFilter = (value) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (!normalized) return "all";
  if (!ADMIN_ORDER_STATUS_FILTERS.has(normalized)) return "all";
  return normalized;
};

const normalizeAdminOrderPaymentMethodFilter = (value) => {
  const normalized = String(value || "").trim();
  if (!normalized) return "";
  return ADMIN_ORDER_PAYMENT_METHODS.has(normalized) ? normalized : null;
};

const normalizeAdminOrderPaymentStatusFilter = (value) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (!normalized) return "";
  return ADMIN_ORDER_PAYMENT_STATUSES.has(normalized) ? normalized : null;
};

const normalizeAdminOrderSortBy = (value) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (!normalized) return "created_at";
  return ADMIN_ORDER_SORT_FIELD_MAP[normalized] ? normalized : "created_at";
};

const normalizeAdminOrderSortOrder = (value) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (normalized === "asc") return "ASC";
  return "DESC";
};

const buildAdminOrderStatusList = (statusFilter) => {
  switch (statusFilter) {
    case "processing":
      return ["Pending", "Hold"];
    case "shipped":
      return ["Dispatched", "In_Transit"];
    case "delivered":
      return ["Delivered"];
    case "cancelled":
      return ["Cancelled"];
    case "refunded":
      return ["Refunded"];
    case "rto":
      return [];
    case "hold":
      return ["Hold"];
    case "pending":
      return ["Pending"];
    case "dispatched":
      return ["Dispatched"];
    case "in_transit":
      return ["In_Transit"];
    default:
      return [];
  }
};

const toIsoDateOrNull = (value) => {
  const text = String(value || "").trim();
  if (!text) return null;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  return date;
};

const toAdminOrderSummary = (row = {}) => {
  const totalOrders = toNumberSafe(row.total_orders);
  const cancelledOrders = toNumberSafe(row.cancelled_orders);

  return {
    total_orders: totalOrders,
    processing_orders: toNumberSafe(row.processing_orders),
    shipped_orders: toNumberSafe(row.shipped_orders),
    delivered_orders: toNumberSafe(row.delivered_orders),
    cancelled_orders: cancelledOrders,
    refunded_orders: toNumberSafe(row.refunded_orders),
    hold_orders: toNumberSafe(row.hold_orders),
    cod_orders: toNumberSafe(row.cod_orders),
    prepaid_orders: toNumberSafe(row.prepaid_orders),
    total_gmv: toNumberSafe(row.total_gmv),
    delivered_gmv: toNumberSafe(row.delivered_gmv),
    cancelled_gmv: toNumberSafe(row.cancelled_gmv),
    avg_order_value: toNumberSafe(row.avg_order_value),
    orders_24h: toNumberSafe(row.orders_24h),
    orders_7d: toNumberSafe(row.orders_7d),
    cancellation_rate:
      totalOrders > 0 ? Number(((cancelledOrders * 100) / totalOrders).toFixed(2)) : 0,
  };
};

const ADMIN_NON_CANCELLABLE_STATUSES = new Set([
  "Cancelled",
  "Refunded",
  "Delivered",
  "Closed",
]);

const normalizeLifecycleStatusToken = (value) =>
  String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");

const canAdminCancelOrder = (order = {}) => {
  const platformStatusRaw = String(order?.status || "").trim();
  const dropshipperStatusRaw = String(order?.dropshipper_order_status || "").trim();
  const platformStatus = normalizeLifecycleStatusToken(platformStatusRaw);
  const dropshipperStatus = normalizeLifecycleStatusToken(dropshipperStatusRaw);

  if (!platformStatus && !dropshipperStatus) {
    return false;
  }

  if (
    ADMIN_NON_CANCELLABLE_STATUSES.has(platformStatusRaw) ||
    ADMIN_NON_CANCELLABLE_STATUSES.has(dropshipperStatusRaw)
  ) {
    return false;
  }

  // Requirement: admin can cancel only until order reaches in-transit state.
  if (platformStatus === "IN_TRANSIT" || dropshipperStatus === "IN_TRANSIT") {
    return false;
  }

  return true;
};

export const getAdminOrderManagement = async (req) => {
  try {
    const pagination = parsePaginationParams(req, {
      defaultLimit: 10,
      maxLimit: 10,
    });

    const statusFilter = normalizeAdminOrderStatusFilter(req?.query?.status);
    const paymentMethodFilter = normalizeAdminOrderPaymentMethodFilter(
      req?.query?.payment_method,
    );
    if (paymentMethodFilter === null) {
      return {
        success: false,
        message: "Invalid payment_method. Use COD or Prepaid.",
      };
    }

    const paymentStatusFilter = normalizeAdminOrderPaymentStatusFilter(
      req?.query?.payment_status,
    );
    if (paymentStatusFilter === null) {
      return {
        success: false,
        message:
          "Invalid payment_status. Use pending, cod_collected, remitted, settled, or refunded.",
      };
    }

    const sortBy = normalizeAdminOrderSortBy(req?.query?.sort_by);
    const sortOrder = normalizeAdminOrderSortOrder(req?.query?.sort_order);
    const searchText = String(req?.query?.search || "").trim();
    const exactOrderId = String(req?.query?.order_id || "").trim();
    const supplierId = String(req?.query?.supplier_id || "").trim();

    const startDateInput = String(req?.query?.start_date || "").trim();
    const endDateInput = String(req?.query?.end_date || "").trim();
    const startDate = toIsoDateOrNull(startDateInput);
    const endDate = toIsoDateOrNull(endDateInput);

    if (startDateInput && !startDate) {
      return { success: false, message: "Invalid start_date format" };
    }
    if (endDateInput && !endDate) {
      return { success: false, message: "Invalid end_date format" };
    }

    const orderWhere = {};
    const statusList = buildAdminOrderStatusList(statusFilter);
    if (statusList.length) {
      orderWhere.status = { [Op.in]: statusList };
    }
    if (statusFilter === "rto") {
      const historyOrderIdSqlRef = await resolveOrderHistoryOrderIdSqlRef();
      orderWhere.order_id = {
        [Op.in]: literal(buildRtoOrderIdSubquery(historyOrderIdSqlRef)),
      };
    }
    if (paymentMethodFilter) {
      orderWhere.payment_method = paymentMethodFilter;
    }
    if (paymentStatusFilter) {
      orderWhere.payment_status = paymentStatusFilter;
    }
    if (supplierId) {
      orderWhere.supplier_id = supplierId;
    }
    if (UUID_TEXT_REGEX.test(exactOrderId)) {
      orderWhere.order_id = exactOrderId;
    }
    if (startDate || endDate) {
      const createdAtWhere = {};
      if (startDate) {
        createdAtWhere[Op.gte] = startDate;
      }
      if (endDate) {
        const endOfDay = new Date(endDate);
        endOfDay.setHours(23, 59, 59, 999);
        createdAtWhere[Op.lte] = endOfDay;
      }
      orderWhere.createdAt = createdAtWhere;
    }

    if (searchText) {
      const [matchedSuppliers, matchedDropshippers] = await Promise.all([
        Supplier.findAll({
          where: {
            [Op.or]: [
              { name: { [Op.iLike]: `%${searchText}%` } },
              { email: { [Op.iLike]: `%${searchText}%` } },
              { number: { [Op.iLike]: `%${searchText}%` } },
            ],
          },
          attributes: ["supplier_id"],
          raw: true,
        }),
        User.findAll({
          where: {
            role: "RESELLER",
            [Op.or]: [
              { name: { [Op.iLike]: `%${searchText}%` } },
              { email: { [Op.iLike]: `%${searchText}%` } },
              { phone_number: { [Op.iLike]: `%${searchText}%` } },
            ],
          },
          attributes: ["user_id"],
          raw: true,
        }),
      ]);

      const matchedSupplierIds = matchedSuppliers
        .map((row) => String(row?.supplier_id || "").trim())
        .filter(Boolean);
      const matchedDropshipperIds = matchedDropshippers
        .map((row) => String(row?.user_id || "").trim())
        .filter(Boolean);

      const searchOr = [
        { shopify_order_id: { [Op.iLike]: `%${searchText}%` } },
        { shopify_order_name: { [Op.iLike]: `%${searchText}%` } },
        { tracking_number: { [Op.iLike]: `%${searchText}%` } },
        { awb_code: { [Op.iLike]: `%${searchText}%` } },
        { customer_first_name: { [Op.iLike]: `%${searchText}%` } },
        { customer_last_name: { [Op.iLike]: `%${searchText}%` } },
        { customer_phone: { [Op.iLike]: `%${searchText}%` } },
        { customer_email: { [Op.iLike]: `%${searchText}%` } },
      ];

      if (/^\d+$/.test(searchText)) {
        searchOr.push({ shopify_order_number: Number(searchText) });
      }
      if (UUID_TEXT_REGEX.test(searchText)) {
        searchOr.push({ order_id: searchText });
      }
      if (matchedSupplierIds.length > 0) {
        searchOr.push({ supplier_id: { [Op.in]: matchedSupplierIds } });
      }
      if (matchedDropshipperIds.length > 0) {
        searchOr.push({ dropshipper_id: { [Op.in]: matchedDropshipperIds } });
      }

      orderWhere[Op.or] = searchOr;
    }

    const orderByField = ADMIN_ORDER_SORT_FIELD_MAP[sortBy] || "createdAt";
    const [summaryRows, statusBreakdownRows, paymentBreakdownRows, listResult] =
      await Promise.all([
        ShopifyOrder.findAll({
          where: orderWhere,
          attributes: [
            [fn("COUNT", col("order_id")), "total_orders"],
            [
              literal(
                `COUNT(*) FILTER (WHERE status IN ('Pending', 'Hold'))`,
              ),
              "processing_orders",
            ],
            [
              literal(
                `COUNT(*) FILTER (WHERE status IN ('Dispatched', 'In_Transit'))`,
              ),
              "shipped_orders",
            ],
            [literal(`COUNT(*) FILTER (WHERE status = 'Delivered')`), "delivered_orders"],
            [literal(`COUNT(*) FILTER (WHERE status = 'Cancelled')`), "cancelled_orders"],
            [literal(`COUNT(*) FILTER (WHERE status = 'Refunded')`), "refunded_orders"],
            [literal(`COUNT(*) FILTER (WHERE status = 'Hold')`), "hold_orders"],
            [literal(`COUNT(*) FILTER (WHERE payment_method = 'COD')`), "cod_orders"],
            [literal(`COUNT(*) FILTER (WHERE payment_method = 'Prepaid')`), "prepaid_orders"],
            [fn("COALESCE", fn("SUM", col("total_price")), 0), "total_gmv"],
            [
              literal(
                `COALESCE(SUM(CASE WHEN status = 'Delivered' THEN COALESCE(total_price, 0) ELSE 0 END), 0)`,
              ),
              "delivered_gmv",
            ],
            [
              literal(
                `COALESCE(SUM(CASE WHEN status = 'Cancelled' THEN COALESCE(total_price, 0) ELSE 0 END), 0)`,
              ),
              "cancelled_gmv",
            ],
            [fn("COALESCE", fn("AVG", col("total_price")), 0), "avg_order_value"],
            [
              literal(`COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 day')`),
              "orders_24h",
            ],
            [
              literal(`COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')`),
              "orders_7d",
            ],
          ],
          raw: true,
        }),
        ShopifyOrder.findAll({
          where: orderWhere,
          attributes: [
            "status",
            [fn("COUNT", col("order_id")), "count"],
          ],
          group: ["status"],
          raw: true,
        }),
        ShopifyOrder.findAll({
          where: orderWhere,
          attributes: [
            "payment_method",
            [fn("COUNT", col("order_id")), "count"],
            [fn("COALESCE", fn("SUM", col("total_price")), 0), "amount"],
          ],
          group: ["payment_method"],
          raw: true,
        }),
        ShopifyOrder.findAndCountAll({
          where: orderWhere,
          attributes: [
            "order_id",
            "shopify_order_id",
            "shopify_order_number",
            "shopify_order_name",
            "status",
            "payment_method",
            "payment_status",
            "total_price",
            "cost_price",
            "platform_margin",
            "supplier_payout",
            "shipping_charges",
            "cod_charges",
            "rto_charges",
            "tracking_number",
            "tracking_carrier",
            "awb_code",
            "pickup_token_number",
            "customer_email",
            "customer_phone",
            "customer_first_name",
            "customer_last_name",
            "dropshipper_id",
            "supplier_id",
            "store_id",
            "store_domain",
            "dropshipper_order_status",
            "createdAt",
            "updatedAt",
          ],
          order: [
            [orderByField, sortOrder],
            ["createdAt", "DESC"],
          ],
          limit: pagination.limit,
          offset: pagination.offset,
        }),
      ]);

    const summary = toAdminOrderSummary(summaryRows?.[0] || {});
    const orders = listResult?.rows || [];
    const totalCount = Number(listResult?.count || 0);

    const customerPhones = Array.from(
      new Set(
        orders
          .map((order) => String(order?.customer_phone || "").trim())
          .filter(Boolean),
      ),
    );
    const duplicatePhoneCountByNumber = new Map();
    const duplicatePhoneOrderRefsByNumber = new Map();
    if (customerPhones.length > 0) {
      const duplicateRows = await ShopifyOrder.findAll({
        where: {
          customer_phone: { [Op.in]: customerPhones },
          status: { [Op.notIn]: ["Cancelled", "Refunded"] },
        },
        attributes: [
          "order_id",
          "customer_phone",
          "shopify_order_id",
          "shopify_order_name",
          "createdAt",
        ],
        order: [["createdAt", "DESC"]],
        raw: true,
      });

      duplicateRows.forEach((row) => {
        const phone = String(row?.customer_phone || "").trim();
        if (!phone) return;

        const orderIdForPhone = String(row?.order_id || "").trim();
        if (!orderIdForPhone) return;

        const refs = duplicatePhoneOrderRefsByNumber.get(phone) || [];
        if (refs.some((entry) => entry.order_id === orderIdForPhone)) {
          return;
        }

        refs.push({
          order_id: orderIdForPhone,
          shopify_order_id: row?.shopify_order_id
            ? String(row.shopify_order_id)
            : null,
          shopify_order_name: row?.shopify_order_name
            ? String(row.shopify_order_name)
            : null,
        });
        duplicatePhoneOrderRefsByNumber.set(phone, refs);
      });

      duplicatePhoneOrderRefsByNumber.forEach((refs, phone) => {
        duplicatePhoneCountByNumber.set(phone, refs.length);
      });
    }

    const orderIds = orders
      .map((order) => String(order?.order_id || "").trim())
      .filter(Boolean);
    const dropshipperIds = Array.from(
      new Set(
        orders
          .map((order) => String(order?.dropshipper_id || "").trim())
          .filter(Boolean),
      ),
    );

    const [orderItemStats, dropshipperRows, resellerRows, supplierAggRows] =
      await Promise.all([
        orderIds.length
          ? ShopifyOrderItem.findAll({
              where: { order_id: { [Op.in]: orderIds } },
              attributes: [
                "order_id",
                [fn("COUNT", col("item_id")), "item_count"],
                [fn("COALESCE", fn("SUM", col("quantity")), 0), "quantity_total"],
              ],
              group: ["order_id"],
              raw: true,
            })
          : [],
        dropshipperIds.length
          ? User.findAll({
              where: {
                user_id: { [Op.in]: dropshipperIds },
              },
              attributes: ["user_id", "name", "email", "phone_number", "status"],
              raw: true,
            })
          : [],
        dropshipperIds.length
          ? Reseller.findAll({
              where: { user_id: { [Op.in]: dropshipperIds } },
              attributes: ["user_id", "reseller_id", "status", "updatedAt", "createdAt"],
              order: [
                ["user_id", "ASC"],
                ["updatedAt", "DESC"],
                ["createdAt", "DESC"],
              ],
              raw: true,
            })
          : [],
        ShopifyOrder.findAll({
          where: orderWhere,
          attributes: [
            "supplier_id",
            [fn("COUNT", col("order_id")), "total_orders"],
            [literal(`COUNT(*) FILTER (WHERE status = 'Delivered')`), "delivered_orders"],
            [literal(`COUNT(*) FILTER (WHERE status = 'Cancelled')`), "cancelled_orders"],
            [literal(`COUNT(*) FILTER (WHERE status IN ('Pending', 'Hold'))`), "processing_orders"],
            [
              literal(`COUNT(*) FILTER (WHERE status IN ('Dispatched', 'In_Transit'))`),
              "shipped_orders",
            ],
            [literal(`COUNT(*) FILTER (WHERE status = 'Refunded')`), "refunded_orders"],
            [fn("COALESCE", fn("SUM", col("total_price")), 0), "gmv"],
            [fn("COALESCE", fn("SUM", col("supplier_payout")), 0), "supplier_payout"],
            [fn("COALESCE", fn("SUM", col("platform_margin")), 0), "platform_margin"],
          ],
          group: ["supplier_id"],
          raw: true,
        }),
      ]);

    const itemStatsByOrderId = new Map(
      orderItemStats.map((row) => [String(row.order_id), row]),
    );
    const dropshipperById = new Map(
      dropshipperRows.map((row) => [String(row.user_id), row]),
    );

    const resellerByUserId = new Map();
    resellerRows.forEach((row) => {
      const userId = String(row?.user_id || "").trim();
      if (!userId || resellerByUserId.has(userId)) return;
      resellerByUserId.set(userId, row);
    });

    const supplierAggById = new Map(
      supplierAggRows.map((row) => [String(row.supplier_id || ""), row]),
    );
    const supplierIds = Array.from(
      new Set(
        supplierAggRows
          .map((row) => String(row?.supplier_id || "").trim())
          .filter(Boolean),
      ),
    );
    const supplierRows = supplierIds.length
      ? await Supplier.findAll({
          where: { supplier_id: { [Op.in]: supplierIds } },
          attributes: ["supplier_id", "name", "email", "number", "account_status"],
          raw: true,
        })
      : [];
    const supplierById = new Map(
      supplierRows.map((row) => [String(row.supplier_id), row]),
    );

    const mappedOrders = orders.map((order) => {
      const plain = toPlainRow(order);
      const orderId = String(plain.order_id || "").trim();
      const dropshipperId = String(plain.dropshipper_id || "").trim();
      const supplierIdForOrder = String(plain.supplier_id || "").trim();
      const customerPhone = String(plain.customer_phone || "").trim();
      const itemStats = itemStatsByOrderId.get(orderId) || {};
      const dropshipper = dropshipperById.get(dropshipperId) || null;
      const reseller = resellerByUserId.get(dropshipperId) || null;
      const supplier = supplierById.get(supplierIdForOrder) || null;
      const duplicateOrderCount = toNumberSafe(
        duplicatePhoneCountByNumber.get(customerPhone),
      );
      const duplicateOrders = duplicatePhoneOrderRefsByNumber.get(customerPhone) || [];
      const pickupPending = canAdminCancelOrder(plain);
      const duplicateAttention = duplicateOrderCount > 1 && pickupPending;
      const cancellable = canAdminCancelOrder(plain);

      return {
        order_id: plain.order_id,
        shopify_order_id: plain.shopify_order_id,
        shopify_order_number: plain.shopify_order_number,
        shopify_order_name: plain.shopify_order_name,
        status: plain.status,
        dropshipper_order_status: plain.dropshipper_order_status || null,
        payment_method: plain.payment_method,
        payment_status: plain.payment_status,
        total_price: toNumberSafe(plain.total_price),
        cost_price: toNumberSafe(plain.cost_price),
        platform_margin: toNumberSafe(plain.platform_margin),
        supplier_payout: toNumberSafe(plain.supplier_payout),
        shipping_charges: toNumberSafe(plain.shipping_charges),
        cod_charges: toNumberSafe(plain.cod_charges),
        rto_charges: toNumberSafe(plain.rto_charges),
        tracking_number: plain.tracking_number || null,
        tracking_carrier: plain.tracking_carrier || null,
        awb_code: plain.awb_code || null,
        pickup_token_number: plain.pickup_token_number || null,
        store_id: plain.store_id || null,
        store_domain: plain.store_domain || null,
        customer_email: plain.customer_email || null,
        customer_phone: plain.customer_phone || null,
        customer_name: [plain.customer_first_name, plain.customer_last_name]
          .map((chunk) => String(chunk || "").trim())
          .filter(Boolean)
          .join(" ") || null,
        created_at: plain.createdAt || null,
        updated_at: plain.updatedAt || null,
        item_count: toNumberSafe(itemStats.item_count),
        quantity_total: toNumberSafe(itemStats.quantity_total),
        duplicate_order_count: duplicateOrderCount,
        duplicate_orders: duplicateOrders,
        is_duplicate_phone_order: duplicateOrderCount > 1,
        is_pickup_pending: pickupPending,
        needs_duplicate_attention: duplicateAttention,
        can_cancel: cancellable,
        supplier: {
          supplier_id: supplierIdForOrder || null,
          name: supplier?.name || null,
          email: supplier?.email || null,
          number: supplier?.number || null,
          account_status: supplier?.account_status || null,
        },
        dropshipper: {
          user_id: dropshipperId || null,
          reseller_id: reseller?.reseller_id || null,
          name: dropshipper?.name || null,
          email: dropshipper?.email || null,
          phone_number: dropshipper?.phone_number || null,
          user_status: dropshipper?.status || null,
          account_status: reseller?.status || null,
        },
      };
    });

    const supplierSummary = supplierIds
      .map((supplierRowId) => {
        const agg = supplierAggById.get(supplierRowId) || {};
        const supplier = supplierById.get(supplierRowId) || {};
        const totalOrders = toNumberSafe(agg.total_orders);
        const cancelledOrders = toNumberSafe(agg.cancelled_orders);
        return {
          supplier_id: supplierRowId,
          name: supplier?.name || null,
          email: supplier?.email || null,
          number: supplier?.number || null,
          account_status: supplier?.account_status || null,
          total_orders: totalOrders,
          delivered_orders: toNumberSafe(agg.delivered_orders),
          cancelled_orders: cancelledOrders,
          processing_orders: toNumberSafe(agg.processing_orders),
          shipped_orders: toNumberSafe(agg.shipped_orders),
          refunded_orders: toNumberSafe(agg.refunded_orders),
          gmv: toNumberSafe(agg.gmv),
          supplier_payout: toNumberSafe(agg.supplier_payout),
          platform_margin: toNumberSafe(agg.platform_margin),
          cancellation_rate:
            totalOrders > 0
              ? Number(((cancelledOrders * 100) / totalOrders).toFixed(2))
              : 0,
        };
      })
      .sort((a, b) => {
        if (b.total_orders !== a.total_orders) {
          return b.total_orders - a.total_orders;
        }
        return String(a.name || "").localeCompare(String(b.name || ""));
      });

    const statusBreakdown = statusBreakdownRows
      .map((row) => ({
        status: row.status || "Unknown",
        count: toNumberSafe(row.count),
      }))
      .sort((a, b) => b.count - a.count);

    const paymentBreakdown = paymentBreakdownRows
      .map((row) => ({
        payment_method: row.payment_method || "Unknown",
        count: toNumberSafe(row.count),
        amount: toNumberSafe(row.amount),
      }))
      .sort((a, b) => b.count - a.count);

    return {
      success: true,
      data: {
        summary,
        status_breakdown: statusBreakdown,
        payment_breakdown: paymentBreakdown,
        orders: mappedOrders,
        supplier_summary: supplierSummary,
        filters: {
          status: statusFilter,
          payment_method: paymentMethodFilter || "all",
          payment_status: paymentStatusFilter || "all",
          search: searchText,
          order_id: UUID_TEXT_REGEX.test(exactOrderId) ? exactOrderId : "",
          supplier_id: supplierId || "",
          start_date: startDateInput || "",
          end_date: endDateInput || "",
          sort_by: sortBy,
          sort_order: sortOrder.toLowerCase(),
        },
        pagination: buildPaginationMeta({
          page: pagination.page,
          limit: pagination.limit,
          totalItems: totalCount,
        }),
      },
    };
  } catch (error) {
    console.error("Error fetching admin order management data:", error);
    return { success: false, message: error.message };
  }
};

const ADMIN_REASSIGNABLE_ORDER_STATUSES = new Set(["Pending"]);

const buildOrderDisplayId = (order) =>
  String(
    order?.shopify_order_name ||
      order?.shopify_order_id ||
      order?.shopify_order_number ||
      order?.order_id ||
      "",
  ).trim();

const buildOrderCustomerName = (order) =>
  [order?.customer_first_name, order?.customer_last_name]
    .map((chunk) => String(chunk || "").trim())
    .filter(Boolean)
    .join(" ");

const throwReassignError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
};

export const reassignAdminOrderSupplier = async (req) => {
  try {
    const orderId = String(req?.params?.order_id || "").trim();
    const reason = String(req?.body?.reason || "").trim();
    const actorDisplayName = "Unicsi Team";

    if (!orderId) {
      return {
        success: false,
        statusCode: 400,
        message: "order_id is required",
      };
    }

    if (reason.length > 500) {
      return {
        success: false,
        statusCode: 400,
        message: "reason cannot exceed 500 characters",
      };
    }

    const txnResult = await ShopifyOrder.sequelize.transaction(
      async (transaction) => {
        const order = await ShopifyOrder.findOne({
          where: { order_id: orderId },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (!order) {
          throwReassignError("Order not found", 404);
        }

        const currentSupplierId = String(order.supplier_id || "").trim();
        if (!currentSupplierId) {
          throwReassignError("Current supplier mapping is missing for this order", 400);
        }

        if (!ADMIN_REASSIGNABLE_ORDER_STATUSES.has(String(order.status || ""))) {
          throwReassignError(
            `Only Pending orders can be reassigned. Current status is ${order.status}.`,
            409,
          );
        }

        // Reminder-only flow: this action never changes supplier assignment.
        const targetSupplierId = currentSupplierId;

        const [currentSupplier, targetSupplier] = await Promise.all([
          Supplier.findOne({
            where: { supplier_id: currentSupplierId },
            attributes: ["supplier_id", "name", "email", "account_status"],
            transaction,
            raw: true,
          }),
          Supplier.findOne({
            where: { supplier_id: targetSupplierId },
            attributes: ["supplier_id", "name", "email", "account_status"],
            transaction,
            raw: true,
          }),
        ]);

        if (!currentSupplier) {
          throwReassignError("Current supplier not found", 404);
        }

        if (!targetSupplier) {
          throwReassignError("Target supplier not found", 404);
        }

        const reminderOnly = currentSupplierId === targetSupplierId;

        if (
          !reminderOnly &&
          String(targetSupplier.account_status || "").toLowerCase() !== "active"
        ) {
          throwReassignError(
            "Target supplier must be active before reassigning orders",
            400,
          );
        }

        const orderDisplayId = buildOrderDisplayId(order);
        const orderCustomerName = buildOrderCustomerName(order);
        const previousNote = String(order.note || "").trim();

        if (reminderOnly) {
          const reminderNoteLine = `[${new Date().toISOString()}] Pickup reminder sent by ${actorDisplayName} to ${
            currentSupplier?.name || currentSupplierId
          }${reason ? ` | Reason: ${reason}` : ""}`;
          const mergedReminderNote = [previousNote, reminderNoteLine]
            .filter(Boolean)
            .join("\n");

          await order.update(
            {
              note: mergedReminderNote,
            },
            { transaction },
          );

          await Notification.create(
            {
              user_id: currentSupplierId,
              user_type: "SUPPLIER",
              title: "Urgent Pickup Reminder",
              message: `Order ${orderDisplayId} is still pending pickup. Please pickup and dispatch urgently.${reason ? ` Reason: ${reason}` : ""}`,
              type: "ORDER",
              reference_id: order.order_id,
              reference_type: "SHOPIFY_ORDER",
              is_read: false,
            },
            { transaction },
          );

          return {
            reminder_only: true,
            order: order.get({ plain: true }),
            orderDisplayId,
            orderCustomerName,
            currentSupplier,
            targetSupplier: currentSupplier,
          };
        }

        const orderNoteLine = `[${new Date().toISOString()}] Reassigned by ${actorDisplayName} from ${
          currentSupplier?.name || currentSupplierId
        } to ${targetSupplier.name || targetSupplierId}${
          reason ? ` | Reason: ${reason}` : ""
        }`;
        const mergedNote = [previousNote, orderNoteLine].filter(Boolean).join("\n");

        await order.update(
          {
            supplier_id: targetSupplierId,
            tracking_number: null,
            tracking_carrier: null,
            tracking_url: null,
            velocity_order_id: null,
            shipment_id: null,
            courier_company_id: null,
            assigned_date_time: null,
            awb_code: null,
            label_url: null,
            manifest_url: null,
            routing_code: null,
            rto_routing_code: null,
            pickup_token_number: null,
            note: mergedNote,
          },
          { transaction },
        );

        await ShopifyOrderItem.update(
          { supplier_id: targetSupplierId },
          {
            where: { order_id: orderId },
            transaction,
          },
        );

        const reassignedMessage = `Order ${orderDisplayId} has been reassigned to your account by ${actorDisplayName}. Please arrange pickup and dispatch as soon as possible.${
          reason ? ` Reason: ${reason}` : ""
        }`;
        const notifications = [
          {
            user_id: targetSupplierId,
            user_type: "SUPPLIER",
            title: "Order Reassigned To You",
            message: reassignedMessage,
            type: "ORDER",
            reference_id: order.order_id,
            reference_type: "SHOPIFY_ORDER",
            is_read: false,
          },
        ];

        if (currentSupplierId !== targetSupplierId) {
          const targetSupplierName =
            String(targetSupplier?.name || "").trim() || "the selected supplier";
          notifications.push({
            user_id: currentSupplierId,
            user_type: "SUPPLIER",
            title: "Order Reassigned",
            message: `Order ${orderDisplayId} has been reassigned to ${targetSupplierName} by ${actorDisplayName}.${reason ? ` Reason: ${reason}` : ""}`,
            type: "ORDER",
            reference_id: order.order_id,
            reference_type: "SHOPIFY_ORDER",
            is_read: false,
          });
        }

        await Notification.bulkCreate(notifications, { transaction });

        return {
          reminder_only: false,
          order: order.get({ plain: true }),
          orderDisplayId,
          orderCustomerName,
          currentSupplier,
          targetSupplier,
        };
      },
    );

    let emailSent = false;
    if (txnResult?.targetSupplier?.email) {
      try {
        if (txnResult?.reminder_only) {
          emailSent = Boolean(
            await notifySupplierPickupReminder({
              to: txnResult.targetSupplier.email,
              supplierName: txnResult.targetSupplier.name,
              orderDisplayId: txnResult.orderDisplayId,
              customerName: txnResult.orderCustomerName,
              reason,
              adminName: actorDisplayName,
            }),
          );
        } else {
          emailSent = Boolean(
            await notifySupplierOrderReassignment({
              to: txnResult.targetSupplier.email,
              supplierName: txnResult.targetSupplier.name,
              orderDisplayId: txnResult.orderDisplayId,
              customerName: txnResult.orderCustomerName,
              reason,
              adminName: actorDisplayName,
            }),
          );
        }
      } catch (emailError) {
        console.error("Failed to send reassignment email to supplier:", emailError);
      }
    }

    return {
      success: true,
      message: txnResult?.reminder_only
        ? "Pickup reminder sent to supplier successfully"
        : "Order reassigned successfully",
      data: {
        order_id: txnResult.order.order_id,
        status: txnResult.order.status,
        reminder_only: Boolean(txnResult?.reminder_only),
        previous_supplier: {
          supplier_id: txnResult.currentSupplier?.supplier_id || null,
          name: txnResult.currentSupplier?.name || null,
        },
        new_supplier: {
          supplier_id: txnResult.targetSupplier?.supplier_id || null,
          name: txnResult.targetSupplier?.name || null,
        },
        email_sent: emailSent,
      },
    };
  } catch (error) {
    const statusCode = Number(error?.statusCode);
    const normalizedStatusCode =
      Number.isInteger(statusCode) && statusCode >= 400 && statusCode < 500
        ? statusCode
        : 500;

    if (normalizedStatusCode === 500) {
      console.error("Error reassigning admin order supplier:", error);
    }

    return {
      success: false,
      statusCode: normalizedStatusCode,
      message: error?.message || "Failed to reassign order supplier",
    };
  }
};

const normalizeShopDomainForAdminOrder = (value) =>
  String(value || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();

const resolveShopifyStoreForAdminOrder = async (order) => {
  const storeId = String(order?.store_id || "").trim();
  if (storeId) {
    const byStoreId = await ShopifyStore.findOne({
      where: { storeId, uninstalled_at: null },
      order: [
        ["is_active", "DESC"],
        ["updatedAt", "DESC"],
      ],
    });
    if (byStoreId) return byStoreId;
  }

  const dropshipperId = String(order?.dropshipper_id || "").trim();
  if (!dropshipperId) return null;

  const stores = await ShopifyStore.findAll({
    where: {
      user_id: dropshipperId,
      uninstalled_at: null,
    },
    order: [
      ["is_active", "DESC"],
      ["updatedAt", "DESC"],
    ],
  });

  if (!stores.length) return null;

  const orderDomain = normalizeShopDomainForAdminOrder(order?.store_domain);
  if (orderDomain) {
    const exact = stores.find(
      (store) =>
        normalizeShopDomainForAdminOrder(store?.store_url) === orderDomain,
    );
    if (exact) return exact;
  }

  return stores[0];
};

const cancelShopifyOrderAtSource = async ({
  shopDomain,
  accessToken,
  shopifyOrderId,
}) => {
  const response = await fetch(
    `https://${shopDomain}/admin/api/2024-01/orders/${shopifyOrderId}/cancel.json`,
    {
      method: "POST",
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: true,
        restock: false,
      }),
    },
  );

  if (response.ok) {
    return {
      ok: true,
      status: response.status,
    };
  }

  let responseMessage = "";
  try {
    const payload = await response.json();
    responseMessage =
      payload?.errors ||
      payload?.error ||
      payload?.message ||
      JSON.stringify(payload);
  } catch {
    responseMessage = await response.text();
  }

  return {
    ok: false,
    status: response.status,
    message: responseMessage || "Shopify cancellation failed",
  };
};

export const cancelAdminOrderFromShopify = async (req) => {
  try {
    const orderId = String(req?.params?.order_id || "").trim();
    const reason = String(req?.body?.reason || "").trim();
    const actorDisplayName = "Unicsi Team";

    if (!orderId) {
      return {
        success: false,
        statusCode: 400,
        message: "order_id is required",
      };
    }

    if (reason.length > 500) {
      return {
        success: false,
        statusCode: 400,
        message: "reason cannot exceed 500 characters",
      };
    }

    const targetOrder = await ShopifyOrder.findOne({
      where: { order_id: orderId },
    });

    if (!targetOrder) {
      return {
        success: false,
        statusCode: 404,
        message: "Order not found",
      };
    }

    if (!canAdminCancelOrder(targetOrder)) {
      return {
        success: false,
        statusCode: 409,
        message:
          "Order cannot be cancelled once it reaches In_Transit or terminal status.",
      };
    }

    const shopifyOrderId = String(targetOrder.shopify_order_id || "").trim();
    if (!shopifyOrderId) {
      return {
        success: false,
        statusCode: 400,
        message: "Shopify order id is missing for this order",
      };
    }

    const store = await resolveShopifyStoreForAdminOrder(targetOrder);
    if (!store || !String(store?.access_token || "").trim()) {
      return {
        success: false,
        statusCode: 400,
        message: "Shopify store connection is missing for this order",
      };
    }

    const shopDomain = normalizeShopDomainForAdminOrder(
      store.store_url || targetOrder.store_domain,
    );
    if (!shopDomain) {
      return {
        success: false,
        statusCode: 400,
        message: "Shopify shop domain is missing for this order",
      };
    }

    const sourceCancelResult = await cancelShopifyOrderAtSource({
      shopDomain,
      accessToken: String(store.access_token || "").trim(),
      shopifyOrderId,
    });

    if (!sourceCancelResult.ok) {
      return {
        success: false,
        statusCode: 502,
        message: `Shopify cancel failed (${sourceCancelResult.status}). ${sourceCancelResult.message}`,
      };
    }

    const txnResult = await ShopifyOrder.sequelize.transaction(
      async (transaction) => {
        const relatedOrders = await ShopifyOrder.findAll({
          where: { shopify_order_id: shopifyOrderId },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        const now = new Date();
        const orderDisplayId = buildOrderDisplayId(targetOrder);
        const supplierIds = new Set();
        const dropshipperIds = new Set();
        let cancelledCount = 0;

        for (const order of relatedOrders) {
          if (!canAdminCancelOrder(order)) {
            continue;
          }

          const previousNote = String(order.note || "").trim();
          const cancelNoteLine = `[${now.toISOString()}] Cancelled by ${actorDisplayName}${
            reason ? ` | Reason: ${reason}` : ""
          }`;
          const mergedNote = [previousNote, cancelNoteLine]
            .filter(Boolean)
            .join("\n");

          await order.update(
            {
              status: "Cancelled",
              dropshipper_order_status: "Cancelled",
              note: mergedNote,
            },
            { transaction },
          );

          const supplierId = String(order.supplier_id || "").trim();
          if (supplierId) {
            supplierIds.add(supplierId);
          }
          const dropshipperId = String(order.dropshipper_id || "").trim();
          if (dropshipperId) {
            dropshipperIds.add(dropshipperId);
          }
          cancelledCount += 1;
        }

        const notifications = [];
        if (supplierIds.size > 0) {
          notifications.push(
            ...Array.from(supplierIds).map((supplierId) => ({
              user_id: supplierId,
              user_type: "SUPPLIER",
              title: "Order Cancelled by Unicsi Team",
              message: `Order ${orderDisplayId} was cancelled from Shopify by ${actorDisplayName}.${reason ? ` Reason: ${reason}` : ""}`,
              type: "ORDER",
              reference_id: targetOrder.order_id,
              reference_type: "SHOPIFY_ORDER",
              is_read: false,
            })),
          );
        }

        if (dropshipperIds.size > 0) {
          notifications.push(
            ...Array.from(dropshipperIds).map((dropshipperId) => ({
              user_id: dropshipperId,
              user_type: "RESELLER",
              title: "Order Cancelled by Unicsi Team",
              message: `Your Shopify order ${orderDisplayId} was cancelled by ${actorDisplayName}.${reason ? ` Reason: ${reason}` : ""}`,
              type: "ORDER",
              reference_id: targetOrder.order_id,
              reference_type: "SHOPIFY_ORDER",
              is_read: false,
            })),
          );
        }

        if (notifications.length > 0) {
          await Notification.bulkCreate(notifications, { transaction });
        }

        return {
          cancelledCount,
          supplierIds: Array.from(supplierIds),
          dropshipperIds: Array.from(dropshipperIds),
          orderDisplayId,
          customerName: buildOrderCustomerName(targetOrder) || "Customer",
        };
      },
    );

    let supplierEmailSentCount = 0;
    if (txnResult.supplierIds.length > 0) {
      const suppliers = await Supplier.findAll({
        where: { supplier_id: { [Op.in]: txnResult.supplierIds } },
        attributes: ["supplier_id", "name", "email"],
        raw: true,
      });

      for (const supplier of suppliers) {
        try {
          const sent = await notifySupplierOrderCancelledByAdmin({
            to: supplier.email,
            supplierName: supplier.name,
            orderDisplayId: txnResult.orderDisplayId,
            customerName: txnResult.customerName,
            reason,
            adminName: actorDisplayName,
          });
          if (sent) supplierEmailSentCount += 1;
        } catch (emailError) {
          console.error(
            "Failed to send cancelled-order email to supplier:",
            emailError,
          );
        }
      }
    }

    let dropshipperEmailSentCount = 0;
    if (txnResult.dropshipperIds.length > 0) {
      const dropshippers = await User.findAll({
        where: {
          user_id: { [Op.in]: txnResult.dropshipperIds },
          role: "RESELLER",
        },
        attributes: ["user_id", "name", "email"],
        raw: true,
      });

      for (const dropshipper of dropshippers) {
        try {
          const sent = await notifyDropshipperOrderCancelledByAdmin({
            to: dropshipper.email,
            dropshipperName: dropshipper.name,
            orderDisplayId: txnResult.orderDisplayId,
            reason,
            adminName: actorDisplayName,
          });
          if (sent) dropshipperEmailSentCount += 1;
        } catch (emailError) {
          console.error(
            "Failed to send cancelled-order email to dropshipper:",
            emailError,
          );
        }
      }
    }

    return {
      success: true,
      message: "Order cancelled from Shopify and updated locally",
      data: {
        order_id: targetOrder.order_id,
        shopify_order_id: shopifyOrderId,
        cancelled_local_orders: txnResult.cancelledCount,
        supplier_notifications: txnResult.supplierIds.length,
        dropshipper_notifications: txnResult.dropshipperIds.length,
        supplier_emails_sent: supplierEmailSentCount,
        dropshipper_emails_sent: dropshipperEmailSentCount,
      },
    };
  } catch (error) {
    console.error("Error cancelling admin Shopify order:", error);
    return {
      success: false,
      statusCode: 500,
      message: error?.message || "Failed to cancel Shopify order",
    };
  }
};


