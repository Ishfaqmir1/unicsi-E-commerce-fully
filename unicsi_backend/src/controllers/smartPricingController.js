import { QueryTypes } from "sequelize";

import sequelize from "../config/database.js";
import {
  Category,
  PlatformSetting,
  Product,
  ProductVariant,
  SupplierPricing,
} from "../models/index.js";

const SMART_PRICING_SETTING_KEY = "SMART_PRICING_ENGINE_CONFIG";
const CATEGORY_POLICY_SETTING_KEY = "PRICING_CATEGORY_POLICY_CONFIG";
const MAX_LIMIT = 200;

const DEFAULT_SMART_PRICING_CONFIG = Object.freeze({
  defaultFloorPct: 18,
  defaultSuggestedMarkupPct: 28,
  categoryRules: {},
  productOverrides: {},
});

const DEFAULT_CATEGORY_POLICY = Object.freeze({
  floor_pct: 18,
  ceiling_pct: 45,
  enforcement: "hard",
});

let supplierPricingVariantColumnState = {
  checkedAt: 0,
  hasVariantId: true,
};
const tableColumnsCache = new Map();

function toFiniteNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toMoney(value, fallback = 0) {
  return Math.round(toFiniteNumber(value, fallback) * 100) / 100;
}

function toPositiveInt(value, fallback = 1) {
  return Math.max(1, Math.trunc(toFiniteNumber(value, fallback)));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeText(value) {
  return String(value || "").trim();
}

function normalizeCategoryPolicyEntry(input, fallback = DEFAULT_CATEGORY_POLICY) {
  const source = input && typeof input === "object" ? input : {};
  const floorPct = clamp(
    toMoney(source.floor_pct, fallback.floor_pct ?? DEFAULT_CATEGORY_POLICY.floor_pct),
    0,
    200,
  );
  const ceilingPct = clamp(
    toMoney(source.ceiling_pct, fallback.ceiling_pct ?? DEFAULT_CATEGORY_POLICY.ceiling_pct),
    floorPct,
    300,
  );
  const enforcement =
    normalizeText(source.enforcement).toLowerCase() === "soft" ? "soft" : "hard";

  return {
    floor_pct: floorPct,
    ceiling_pct: ceilingPct,
    enforcement,
  };
}

function normalizeCategoryPolicies(input) {
  const source = input && typeof input === "object" ? input : {};
  const result = {};
  for (const [categoryId, value] of Object.entries(source)) {
    if (!categoryId || !value || typeof value !== "object") continue;
    result[String(categoryId)] = normalizeCategoryPolicyEntry(value);
  }
  return result;
}

function parseBooleanInput(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "y"].includes(normalized)) return true;
    if (["false", "0", "no", "n"].includes(normalized)) return false;
  }
  return null;
}

function percentile(sortedValues, ratio) {
  if (!Array.isArray(sortedValues) || sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return sortedValues[0];
  const safeRatio = clamp(toFiniteNumber(ratio, 0), 0, 1);
  const index = (sortedValues.length - 1) * safeRatio;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sortedValues[lower];
  const weight = index - lower;
  return sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight;
}

function normalizeSmartPricingConfig(input, base = DEFAULT_SMART_PRICING_CONFIG) {
  const source = input && typeof input === "object" ? input : {};
  const baseValue = base && typeof base === "object" ? base : DEFAULT_SMART_PRICING_CONFIG;

  const defaultFloorPct = clamp(
    toMoney(
      source.defaultFloorPct ?? source.default_floor_pct ?? baseValue.defaultFloorPct,
      DEFAULT_SMART_PRICING_CONFIG.defaultFloorPct,
    ),
    0,
    200,
  );
  const defaultSuggestedMarkupPct = clamp(
    toMoney(
      source.defaultSuggestedMarkupPct ??
        source.default_suggested_markup_pct ??
        baseValue.defaultSuggestedMarkupPct,
      DEFAULT_SMART_PRICING_CONFIG.defaultSuggestedMarkupPct,
    ),
    0,
    300,
  );

  const categoryRulesInput =
    source.categoryRules && typeof source.categoryRules === "object"
      ? source.categoryRules
      : {};
  const normalizedCategoryRules = {};
  for (const [categoryId, value] of Object.entries(categoryRulesInput)) {
    if (!categoryId || !value || typeof value !== "object") continue;
    const floorPct = clamp(
      toMoney(value.floorPct ?? value.floor_pct ?? defaultFloorPct, defaultFloorPct),
      0,
      200,
    );
    const ceilingPct = clamp(
      toMoney(
        value.ceilingPct ?? value.ceiling_pct ?? Math.max(floorPct + 5, floorPct),
        Math.max(floorPct + 5, floorPct),
      ),
      floorPct,
      300,
    );
    normalizedCategoryRules[String(categoryId)] = {
      floorPct,
      ceilingPct,
    };
  }

  const productOverridesInput =
    source.productOverrides && typeof source.productOverrides === "object"
      ? source.productOverrides
      : {};
  const normalizedProductOverrides = {};
  for (const [variantId, value] of Object.entries(productOverridesInput)) {
    if (!variantId || !value || typeof value !== "object") continue;
    normalizedProductOverrides[String(variantId)] = {
      isLocked: Boolean(value.isLocked ?? value.is_locked),
    };
  }

  return {
    defaultFloorPct,
    defaultSuggestedMarkupPct,
    categoryRules: normalizedCategoryRules,
    productOverrides: normalizedProductOverrides,
  };
}

async function loadSmartPricingConfigRow() {
  return PlatformSetting.findOne({
    where: { setting_key: SMART_PRICING_SETTING_KEY },
  });
}

async function loadSmartPricingConfig() {
  const row = await loadSmartPricingConfigRow();
  return normalizeSmartPricingConfig(row?.setting_value, DEFAULT_SMART_PRICING_CONFIG);
}

async function loadCategoryPolicyMap() {
  const row = await PlatformSetting.findOne({
    where: { setting_key: CATEGORY_POLICY_SETTING_KEY },
  });
  return normalizeCategoryPolicies(row?.setting_value);
}

async function saveSmartPricingConfig(nextConfig, userId) {
  const row = await loadSmartPricingConfigRow();
  const normalized = normalizeSmartPricingConfig(nextConfig, DEFAULT_SMART_PRICING_CONFIG);
  const payload = {
    ...normalized,
    updated_at: new Date().toISOString(),
    updated_by: userId || null,
  };

  if (!row) {
    await PlatformSetting.create({
      setting_key: SMART_PRICING_SETTING_KEY,
      setting_value: payload,
      description: "Smart pricing engine configuration and overrides",
    });
    return payload;
  }

  row.setting_value = payload;
  if (!row.description) {
    row.description = "Smart pricing engine configuration and overrides";
  }
  await row.save();
  return payload;
}

function getCategoryKey(categoryId) {
  if (!categoryId) return "uncategorized";
  return String(categoryId).trim() || "uncategorized";
}

function getCategoryLabel(categoryName) {
  const name = normalizeText(categoryName);
  return name || "Uncategorized";
}

function computeBasePrice(row) {
  const transfer = toMoney(
    row.transfer_price ?? row.variant_cost_price ?? row.supplier_base_cost ?? 0,
    0,
  );
  const courier = toMoney(row.default_shipping_charge, 0);
  const platformFee = toMoney(row.platform_fee, 0);

  let base = toMoney(row.base_price, NaN);
  if (!Number.isFinite(base) || base <= 0) {
    base = toMoney(transfer + courier + platformFee, 0);
  }
  if (base <= 0) {
    base = toMoney(row.supplier_base_cost, 0);
  }
  return {
    transferPrice: transfer,
    courierCharge: courier,
    platformFee,
    basePrice: Math.max(0, base),
  };
}

function computeMarginPct(basePrice, sellingPrice) {
  if (!Number.isFinite(basePrice) || basePrice <= 0) return 0;
  return toMoney(((sellingPrice - basePrice) / basePrice) * 100, 0);
}

function sanitizeSearchValue(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function buildPricingGuide(defaultFloorPct, defaultSuggestedMarkupPct) {
  return [
    {
      step: 1,
      title: "Base = TP + Courier + Platform Fee",
      description: "Per-variant cost stack is computed from product pricing fields.",
    },
    {
      step: 2,
      title: `Min SP floor = Base x (1 + ${defaultFloorPct}%)`,
      description: "Listings below this floor are marked in below-floor alerts.",
    },
    {
      step: 3,
      title: `Suggested SP = Base x (1 + ${defaultSuggestedMarkupPct}%)`,
      description: "Recommendation can be fine-tuned by category floor and ceiling.",
    },
    {
      step: 4,
      title: "Locked products stay enforced",
      description: "Locked variants remain controlled until manually unlocked by admin.",
    },
  ];
}

async function hasSupplierPricingVariantIdColumn() {
  const cacheTtlMs = 60 * 1000;
  const now = Date.now();
  if (now - supplierPricingVariantColumnState.checkedAt < cacheTtlMs) {
    return supplierPricingVariantColumnState.hasVariantId;
  }

  try {
    const rows = await sequelize.query(
      `
        SELECT EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'supplier_pricing'
            AND column_name = 'variant_id'
        ) AS has_variant_id
      `,
      { type: QueryTypes.SELECT },
    );
    const hasVariantId = Boolean(rows?.[0]?.has_variant_id);
    supplierPricingVariantColumnState = {
      checkedAt: now,
      hasVariantId,
    };
    return hasVariantId;
  } catch (error) {
    supplierPricingVariantColumnState = {
      checkedAt: now,
      hasVariantId: true,
    };
    return true;
  }
}

async function getTableColumns(tableName) {
  const key = String(tableName || "").trim().toLowerCase();
  if (!key) return new Set();

  const cacheTtlMs = 60 * 1000;
  const now = Date.now();
  const cached = tableColumnsCache.get(key);
  if (cached && now - cached.checkedAt < cacheTtlMs) {
    return cached.columns;
  }

  try {
    const rows = await sequelize.query(
      `
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = :tableName
      `,
      {
        type: QueryTypes.SELECT,
        replacements: { tableName: key },
      },
    );
    const columns = new Set(
      (rows || [])
        .map((row) => String(row?.column_name || "").trim().toLowerCase())
        .filter(Boolean),
    );
    tableColumnsCache.set(key, { checkedAt: now, columns });
    return columns;
  } catch (error) {
    const unknown = new Set(["*"]);
    tableColumnsCache.set(key, { checkedAt: now, columns: unknown });
    return unknown;
  }
}

function hasColumn(columns, columnName) {
  if (!(columns instanceof Set)) return false;
  if (columns.has("*")) return true;
  return columns.has(String(columnName || "").trim().toLowerCase());
}

export async function getSmartPricingOverview(req, res) {
  try {
    const page = toPositiveInt(req.query.page, 1);
    const limit = clamp(toPositiveInt(req.query.limit, 20), 1, MAX_LIMIT);
    const rawSearch = sanitizeSearchValue(req.query.search);
    const [config, categoryPolicyMap] = await Promise.all([
      loadSmartPricingConfig(),
      loadCategoryPolicyMap(),
    ]);
    const hasVariantIdColumn = await hasSupplierPricingVariantIdColumn();
    const [variantColumns, productColumns, categoryColumns, supplierPricingColumns] =
      await Promise.all([
        getTableColumns("product_variants"),
        getTableColumns("products"),
        getTableColumns("categories"),
        getTableColumns("supplier_pricing"),
      ]);

    if (!hasColumn(variantColumns, "variant_id")) {
      throw new Error("Missing required column product_variants.variant_id");
    }
    if (!hasColumn(variantColumns, "product_id")) {
      throw new Error("Missing required column product_variants.product_id");
    }

    const productJoinIdColumn = hasColumn(productColumns, "product_id")
      ? "product_id"
      : hasColumn(productColumns, "id")
        ? "id"
        : null;
    if (!productJoinIdColumn) {
      throw new Error("Missing required products primary id column");
    }

    const selectFields = [
      "pv.variant_id",
      "pv.product_id",
      hasColumn(variantColumns, "sku") ? "pv.sku" : "NULL::text AS sku",
      hasColumn(variantColumns, "title")
        ? "pv.title AS variant_title"
        : "NULL::text AS variant_title",
      hasColumn(variantColumns, "price")
        ? "pv.price AS variant_price"
        : "NULL::numeric AS variant_price",
      hasColumn(variantColumns, "cost_price")
        ? "pv.cost_price AS variant_cost_price"
        : "NULL::numeric AS variant_cost_price",
      hasColumn(productColumns, "title")
        ? "p.title AS product_title"
        : "NULL::text AS product_title",
      hasColumn(productColumns, "transfer_price")
        ? "p.transfer_price"
        : "NULL::numeric AS transfer_price",
      hasColumn(productColumns, "default_shipping_charge")
        ? "p.default_shipping_charge"
        : "NULL::numeric AS default_shipping_charge",
      hasColumn(productColumns, "platform_fee")
        ? "p.platform_fee"
        : "NULL::numeric AS platform_fee",
      hasColumn(productColumns, "base_price")
        ? "p.base_price"
        : "NULL::numeric AS base_price",
      hasColumn(productColumns, "category_id")
        ? "p.category_id"
        : "NULL::uuid AS category_id",
    ];

    const queryParts = [
      "FROM product_variants pv",
      `INNER JOIN products p ON p.${productJoinIdColumn} = pv.product_id`,
    ];

    if (
      hasColumn(productColumns, "category_id") &&
      hasColumn(categoryColumns, "id") &&
      hasColumn(categoryColumns, "name")
    ) {
      queryParts.push("LEFT JOIN categories c ON c.id = p.category_id");
      selectFields.push("c.name AS category_name");
    } else {
      selectFields.push("NULL::text AS category_name");
    }

    let supplierPricingJoined = false;
    if (supplierPricingColumns.size > 0) {
      const canJoinByVariantId =
        hasVariantIdColumn &&
        hasColumn(supplierPricingColumns, "variant_id");
      const canJoinBySku =
        hasColumn(variantColumns, "sku") &&
        hasColumn(supplierPricingColumns, "sku");

      if (canJoinByVariantId || canJoinBySku) {
        const whereClause = canJoinByVariantId && canJoinBySku
          ? "(sp.variant_id = pv.variant_id OR (sp.variant_id IS NULL AND sp.sku = pv.sku))"
          : canJoinByVariantId
            ? "sp.variant_id = pv.variant_id"
            : "sp.sku = pv.sku";

        const orderByClause = hasColumn(supplierPricingColumns, "updated_at")
          ? "ORDER BY sp.updated_at DESC NULLS LAST"
          : hasColumn(supplierPricingColumns, "created_at")
            ? "ORDER BY sp.created_at DESC NULLS LAST"
            : "";

        queryParts.push(`
          LEFT JOIN LATERAL (
            SELECT
              sp.min_selling_price,
              sp.base_cost
            FROM supplier_pricing sp
            WHERE ${whereClause}
            ${orderByClause}
            LIMIT 1
          ) sp ON TRUE
        `);
        supplierPricingJoined = true;
      }
    }

    if (supplierPricingJoined && hasColumn(supplierPricingColumns, "min_selling_price")) {
      selectFields.push("sp.min_selling_price");
    } else {
      selectFields.push("NULL::numeric AS min_selling_price");
    }

    if (supplierPricingJoined && hasColumn(supplierPricingColumns, "base_cost")) {
      selectFields.push("sp.base_cost AS supplier_base_cost");
    } else {
      selectFields.push("NULL::numeric AS supplier_base_cost");
    }

    const whereParts = [];
    if (hasColumn(variantColumns, "is_active")) {
      whereParts.push("pv.is_active = TRUE");
    }
    if (hasColumn(productColumns, "approval_status")) {
      whereParts.push("p.approval_status = 'approved'");
    }

    const querySql = `
      SELECT
        ${selectFields.join(",\n        ")}
      ${queryParts.join("\n      ")}
      ${whereParts.length ? `WHERE ${whereParts.join("\n        AND ")}` : ""}
    `;

    const rawRows = await sequelize.query(querySql, {
      type: QueryTypes.SELECT,
    });

    const categoryBuckets = new Map();
    const staged = rawRows.map((row) => {
      const base = computeBasePrice(row);
      const categoryId = getCategoryKey(row.category_id);
      const categoryName = getCategoryLabel(row.category_name);
      const hasConfiguredMinSpFromPricing =
        row.min_selling_price !== null &&
        row.min_selling_price !== undefined &&
        row.min_selling_price !== "";
      const configuredMinSpFromPricing = hasConfiguredMinSpFromPricing
        ? toMoney(row.min_selling_price, 0)
        : 0;
      const configuredMinSpFromVariant = toMoney(row.variant_price, 0);
      const configuredMinSp = hasConfiguredMinSpFromPricing
        ? Math.max(0, configuredMinSpFromPricing)
        : Math.max(0, configuredMinSpFromVariant);
      const minSpSource =
        hasConfiguredMinSpFromPricing
          ? "manual"
          : configuredMinSp > 0
            ? "variant_price"
            : "none";
      const currentMarginPct = computeMarginPct(base.basePrice, configuredMinSp);

      const bucket = categoryBuckets.get(categoryId) || {
        category_id: categoryId,
        category_name: categoryName,
        product_count: 0,
        margins: [],
      };
      bucket.product_count += 1;
      if (configuredMinSp > 0 && Number.isFinite(currentMarginPct)) {
        bucket.margins.push(currentMarginPct);
      }
      categoryBuckets.set(categoryId, bucket);

      return {
        variantId: String(row.variant_id),
        productId: String(row.product_id),
        sku: normalizeText(row.sku),
        variantTitle: normalizeText(row.variant_title),
        productTitle: normalizeText(row.product_title),
        categoryId,
        categoryName,
        variantPrice: toMoney(row.variant_price, configuredMinSp),
        transferPrice: base.transferPrice,
        courierCharge: base.courierCharge,
        platformFee: base.platformFee,
        basePrice: base.basePrice,
        configuredMinSp,
        minSpSource,
      };
    });

    const resolvedCategoryRules = {};
    for (const [categoryId, bucket] of categoryBuckets.entries()) {
      const sortedMargins = [...bucket.margins].sort((a, b) => a - b);
      const derivedFloor =
        sortedMargins.length > 0
          ? clamp(
              toMoney(percentile(sortedMargins, 0.2), config.defaultFloorPct),
              config.defaultFloorPct,
              200,
            )
          : config.defaultFloorPct;
      const derivedCeiling =
        sortedMargins.length > 0
          ? clamp(
              toMoney(
                Math.max(
                  percentile(sortedMargins, 0.9),
                  derivedFloor,
                ),
                Math.max(config.defaultSuggestedMarkupPct, derivedFloor),
              ),
              derivedFloor,
              300,
            )
          : clamp(
              Math.max(config.defaultSuggestedMarkupPct + 20, derivedFloor),
              derivedFloor,
              300,
            );

      const manualRule = config.categoryRules[categoryId];
      const floorPct = manualRule?.floorPct ?? derivedFloor;
      const ceilingPct = clamp(
        manualRule?.ceilingPct ?? derivedCeiling,
        floorPct,
        300,
      );

      resolvedCategoryRules[categoryId] = {
        category_id: categoryId,
        category_name: bucket.category_name,
        floor_pct: toMoney(floorPct, config.defaultFloorPct),
        ceiling_pct: toMoney(ceilingPct, Math.max(floorPct, config.defaultSuggestedMarkupPct)),
        product_count: bucket.product_count,
        derived_floor_pct: toMoney(derivedFloor, config.defaultFloorPct),
        derived_ceiling_pct: toMoney(derivedCeiling, config.defaultSuggestedMarkupPct),
        has_manual_override: Boolean(manualRule),
      };
    }

    const finalRows = staged.map((row) => {
      const rule =
        resolvedCategoryRules[row.categoryId] || {
          floor_pct: config.defaultFloorPct,
          ceiling_pct: Math.max(config.defaultSuggestedMarkupPct, config.defaultFloorPct),
        };
      const categoryPolicy = categoryPolicyMap[row.categoryId] || null;
      const enforcement =
        normalizeText(categoryPolicy?.enforcement).toLowerCase() === "soft"
          ? "soft"
          : "hard";

      const floorPct = toMoney(rule.floor_pct, config.defaultFloorPct);
      const ceilingPct = toMoney(
        Math.max(rule.ceiling_pct, floorPct),
        Math.max(config.defaultSuggestedMarkupPct, floorPct),
      );
      const minFloorSp = toMoney(row.basePrice * (1 + floorPct / 100), 0);
      const configuredMinSp = Math.max(0, row.configuredMinSp);
      const enforcedMinSp =
        enforcement === "hard"
          ? toMoney(Math.max(configuredMinSp || 0, minFloorSp), minFloorSp)
          : toMoney(configuredMinSp || 0, 0);
      const suggestedMarkupPct = Math.max(config.defaultSuggestedMarkupPct, floorPct);
      const suggestedByMarkup = toMoney(
        row.basePrice * (1 + suggestedMarkupPct / 100),
        0,
      );
      const suggestedCeiling = toMoney(
        row.basePrice * (1 + ceilingPct / 100),
        suggestedByMarkup,
      );
      const suggestedSp = toMoney(
        Math.min(Math.max(suggestedByMarkup, enforcedMinSp), suggestedCeiling),
        enforcedMinSp,
      );
      const liveSellingPrice = toMoney(
        row.variantPrice > 0 ? row.variantPrice : enforcedMinSp,
        enforcedMinSp,
      );

      const productOverride = config.productOverrides[row.variantId] || null;
      const isLocked = Boolean(productOverride?.isLocked);
      const belowFloorAlert =
        liveSellingPrice > 0
          ? liveSellingPrice + 0.0001 < minFloorSp
          : false;

      return {
        variant_id: row.variantId,
        product_id: row.productId,
        product_name: row.productTitle || row.variantTitle || row.sku || "Untitled product",
        variant_title: row.variantTitle || null,
        sku: row.sku || null,
        category_id: row.categoryId,
        category_name: row.categoryName,
        transfer_price: row.transferPrice,
        courier_charge: row.courierCharge,
        platform_fee: row.platformFee,
        base_price: row.basePrice,
        selling_price: liveSellingPrice,
        min_sp_configured: configuredMinSp,
        min_sp_source: row.minSpSource,
        min_sp_floor: minFloorSp,
        min_sp_enforced: enforcedMinSp,
        suggested_sp: suggestedSp,
        margin_pct: computeMarginPct(row.basePrice, enforcedMinSp),
        floor_pct: floorPct,
        ceiling_pct: ceilingPct,
        enforcement,
        is_locked: isLocked,
        below_floor_alert: belowFloorAlert,
      };
    });

    const sortedRules = Object.values(resolvedCategoryRules)
      .sort((left, right) => right.product_count - left.product_count);

    const avgMarginEnforcedPct =
      finalRows.length > 0
        ? toMoney(
            finalRows.reduce((sum, row) => sum + toFiniteNumber(row.margin_pct, 0), 0) /
              finalRows.length,
            0,
          )
        : 0;

    const minMarginFloorPct =
      sortedRules.length > 0
        ? toMoney(
            Math.min(...sortedRules.map((rule) => toFiniteNumber(rule.floor_pct, config.defaultFloorPct))),
            config.defaultFloorPct,
          )
        : config.defaultFloorPct;

    const lockedProducts = finalRows.filter((row) => row.is_locked).length;
    const belowFloorAlerts = finalRows.filter((row) => row.below_floor_alert).length;

    const filteredRows = rawSearch
      ? finalRows.filter((row) => {
          const haystack = [
            row.product_name,
            row.variant_title,
            row.sku,
            row.category_name,
            row.product_id,
            row.variant_id,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(rawSearch);
        })
      : finalRows;

    const totalItems = filteredRows.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const safePage = clamp(page, 1, totalPages);
    const pagedRows = filteredRows.slice((safePage - 1) * limit, safePage * limit);

    return res.status(200).json({
      success: true,
      data: {
        generated_at: new Date().toISOString(),
        summary: {
          avg_margin_enforced_pct: avgMarginEnforcedPct,
          min_margin_floor_pct: minMarginFloorPct,
          locked_products: lockedProducts,
          below_floor_alerts: belowFloorAlerts,
          total_products: finalRows.length,
        },
        settings: {
          default_floor_pct: config.defaultFloorPct,
          default_suggested_markup_pct: config.defaultSuggestedMarkupPct,
        },
        category_rules: sortedRules,
        guide: buildPricingGuide(config.defaultFloorPct, config.defaultSuggestedMarkupPct),
        ledger: {
          rows: pagedRows,
          pagination: {
            page: safePage,
            limit,
            totalItems,
            totalPages,
          },
          totals: {
            total_rows: finalRows.length,
            filtered_rows: filteredRows.length,
          },
        },
      },
    });
  } catch (error) {
    console.error("getSmartPricingOverview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch smart pricing data",
      ...(process.env.NODE_ENV !== "production" && error?.message
        ? { detail: String(error.message) }
        : {}),
    });
  }
}

export async function updateSmartPricingSettings(req, res) {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const hasDefaultFloor =
      body.default_floor_pct !== undefined || body.defaultFloorPct !== undefined;
    const hasDefaultSuggested =
      body.default_suggested_markup_pct !== undefined ||
      body.defaultSuggestedMarkupPct !== undefined;

    if (!hasDefaultFloor && !hasDefaultSuggested) {
      return res.status(400).json({
        success: false,
        message:
          "At least one field is required: default_floor_pct, default_suggested_markup_pct",
      });
    }

    const current = await loadSmartPricingConfig();
    const next = { ...current };

    if (hasDefaultFloor) {
      const parsed = Number(
        body.default_floor_pct !== undefined
          ? body.default_floor_pct
          : body.defaultFloorPct,
      );
      if (!Number.isFinite(parsed)) {
        return res.status(400).json({
          success: false,
          message: "default_floor_pct must be a valid number",
        });
      }
      next.defaultFloorPct = clamp(toMoney(parsed, current.defaultFloorPct), 0, 200);
    }

    if (hasDefaultSuggested) {
      const parsed = Number(
        body.default_suggested_markup_pct !== undefined
          ? body.default_suggested_markup_pct
          : body.defaultSuggestedMarkupPct,
      );
      if (!Number.isFinite(parsed)) {
        return res.status(400).json({
          success: false,
          message: "default_suggested_markup_pct must be a valid number",
        });
      }
      next.defaultSuggestedMarkupPct = clamp(
        toMoney(parsed, current.defaultSuggestedMarkupPct),
        0,
        300,
      );
    }

    const actorId = req.user?.userId || null;
    const saved = await saveSmartPricingConfig(next, actorId);

    return res.status(200).json({
      success: true,
      message: "Smart pricing settings updated successfully",
      data: {
        settings: {
          default_floor_pct: saved.defaultFloorPct,
          default_suggested_markup_pct: saved.defaultSuggestedMarkupPct,
        },
      },
    });
  } catch (error) {
    console.error("updateSmartPricingSettings error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update smart pricing settings",
    });
  }
}

export async function upsertSmartPricingCategoryRule(req, res) {
  try {
    const categoryId = normalizeText(req.params.category_id);
    if (!categoryId || categoryId === "uncategorized") {
      return res.status(400).json({
        success: false,
        message: "A valid category_id is required",
      });
    }

    const category = await Category.findOne({
      where: { id: categoryId },
      attributes: ["id", "name"],
    });
    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const removeRule = parseBooleanInput(body.remove);

    const current = await loadSmartPricingConfig();
    const next = { ...current, categoryRules: { ...current.categoryRules } };

    if (removeRule === true) {
      delete next.categoryRules[categoryId];
    } else {
      const rawFloor =
        body.floor_pct !== undefined ? body.floor_pct : body.floorPct;
      const rawCeiling =
        body.ceiling_pct !== undefined ? body.ceiling_pct : body.ceilingPct;

      if (rawFloor === undefined && rawCeiling === undefined) {
        return res.status(400).json({
          success: false,
          message: "floor_pct or ceiling_pct is required",
        });
      }

      const previous = next.categoryRules[categoryId] || {
        floorPct: current.defaultFloorPct,
        ceilingPct: Math.max(current.defaultSuggestedMarkupPct, current.defaultFloorPct),
      };

      const floorPct =
        rawFloor === undefined
          ? previous.floorPct
          : clamp(toMoney(rawFloor, previous.floorPct), 0, 200);
      const ceilingPct =
        rawCeiling === undefined
          ? previous.ceilingPct
          : clamp(toMoney(rawCeiling, previous.ceilingPct), floorPct, 300);

      next.categoryRules[categoryId] = {
        floorPct,
        ceilingPct,
      };
    }

    const actorId = req.user?.userId || null;
    const saved = await saveSmartPricingConfig(next, actorId);
    const savedRule = saved.categoryRules?.[categoryId] || null;

    return res.status(200).json({
      success: true,
      message: removeRule === true ? "Category rule removed" : "Category rule updated",
      data: {
        category_id: categoryId,
        category_name: category.name || null,
        rule: savedRule
          ? {
              floor_pct: savedRule.floorPct,
              ceiling_pct: savedRule.ceilingPct,
            }
          : null,
      },
    });
  } catch (error) {
    console.error("upsertSmartPricingCategoryRule error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update category rule",
    });
  }
}

export async function updateSmartPricingProduct(req, res) {
  try {
    const variantId = normalizeText(req.params.variant_id);
    if (!variantId) {
      return res.status(400).json({
        success: false,
        message: "variant_id is required",
      });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const hasMinSp = body.min_sp !== undefined || body.minSp !== undefined;
    const hasSellingPrice =
      body.selling_price !== undefined || body.sellingPrice !== undefined;
    const hasLock = body.is_locked !== undefined || body.isLocked !== undefined;
    const hasTransferPrice =
      body.transfer_price !== undefined ||
      body.transferPrice !== undefined ||
      body.tp !== undefined;
    const hasCourierCharge =
      body.courier_charge !== undefined ||
      body.courierCharge !== undefined ||
      body.default_shipping_charge !== undefined ||
      body.defaultShippingCharge !== undefined ||
      body.shipping_fee !== undefined ||
      body.shippingFee !== undefined;
    const hasPlatformFee =
      body.platform_fee !== undefined || body.platformFee !== undefined;
    const hasVariantIdColumn = await hasSupplierPricingVariantIdColumn();

    if (
      !hasMinSp &&
      !hasSellingPrice &&
      !hasLock &&
      !hasTransferPrice &&
      !hasCourierCharge &&
      !hasPlatformFee
    ) {
      return res.status(400).json({
        success: false,
        message:
          "At least one field is required: min_sp, transfer_price, courier_charge, platform_fee, is_locked",
      });
    }

    const variant = await ProductVariant.findOne({
      where: { variant_id: variantId },
      include: [
        {
          model: Product,
          as: "product",
          attributes: [
            "product_id",
            "title",
            "transfer_price",
            "default_shipping_charge",
            "platform_fee",
            "base_price",
            "approval_status",
            "lifecycle_status",
          ],
        },
      ],
    });

    if (!variant || !variant.product) {
      return res.status(404).json({
        success: false,
        message: "Variant not found",
      });
    }

    const productPlain = typeof variant.product.get === "function"
      ? variant.product.get({ plain: true })
      : variant.product;
    if (productPlain.approval_status !== "approved") {
      return res.status(400).json({
        success: false,
        message: "Only approved products can be adjusted",
      });
    }

    const pricingLookupWhere = hasVariantIdColumn
      ? { variant_id: variantId }
      : { sku: variant.sku || variantId };
    let existingPricing = await SupplierPricing.findOne({
      where: pricingLookupWhere,
    });
    if (!existingPricing && hasVariantIdColumn && variant.sku) {
      const pricingBySku = await SupplierPricing.findOne({
        where: { sku: variant.sku },
        order: [["updatedAt", "DESC"]],
      });
      if (pricingBySku) {
        if (!pricingBySku.variant_id) {
          pricingBySku.variant_id = variantId;
          await pricingBySku.save();
        }
        existingPricing = pricingBySku;
      }
    }
    let nextTransferPrice = toMoney(
      productPlain.transfer_price ??
        variant.cost_price ??
        existingPricing?.base_cost ??
        0,
      0,
    );
    let nextCourierCharge = toMoney(productPlain.default_shipping_charge, 0);
    let nextPlatformFee = toMoney(productPlain.platform_fee, 0);

    if (hasTransferPrice) {
      const rawTransfer =
        body.transfer_price !== undefined
          ? body.transfer_price
          : body.transferPrice !== undefined
            ? body.transferPrice
            : body.tp;
      const parsedTransfer = Number(rawTransfer);
      if (!Number.isFinite(parsedTransfer) || parsedTransfer < 0) {
        return res.status(400).json({
          success: false,
          message: "transfer_price must be a non-negative number",
        });
      }
      nextTransferPrice = toMoney(parsedTransfer, 0);
    }

    if (hasCourierCharge) {
      const rawCourier =
        body.courier_charge !== undefined
          ? body.courier_charge
          : body.courierCharge !== undefined
            ? body.courierCharge
            : body.default_shipping_charge !== undefined
              ? body.default_shipping_charge
              : body.defaultShippingCharge !== undefined
                ? body.defaultShippingCharge
                : body.shipping_fee !== undefined
                  ? body.shipping_fee
                  : body.shippingFee;
      const parsedCourier = Number(rawCourier);
      if (!Number.isFinite(parsedCourier) || parsedCourier < 0) {
        return res.status(400).json({
          success: false,
          message: "courier_charge must be a non-negative number",
        });
      }
      nextCourierCharge = toMoney(parsedCourier, 0);
    }

    if (hasPlatformFee) {
      const rawPlatform =
        body.platform_fee !== undefined ? body.platform_fee : body.platformFee;
      const parsedPlatform = Number(rawPlatform);
      if (!Number.isFinite(parsedPlatform) || parsedPlatform < 0) {
        return res.status(400).json({
          success: false,
          message: "platform_fee must be a non-negative number",
        });
      }
      nextPlatformFee = toMoney(parsedPlatform, 0);
    }

    const hasCostFieldUpdate = hasTransferPrice || hasCourierCharge || hasPlatformFee;
    const nextBasePrice = toMoney(
      nextTransferPrice + nextCourierCharge + nextPlatformFee,
      0,
    );

    if (hasCostFieldUpdate) {
      variant.product.transfer_price = nextTransferPrice;
      variant.product.default_shipping_charge = nextCourierCharge;
      variant.product.platform_fee = nextPlatformFee;
      variant.product.base_price = nextBasePrice;
      await variant.product.save();
    }

    const base = computeBasePrice({
      ...productPlain,
      transfer_price: nextTransferPrice,
      default_shipping_charge: nextCourierCharge,
      platform_fee: nextPlatformFee,
      base_price: nextBasePrice,
      variant_cost_price: variant.cost_price,
      supplier_base_cost: existingPricing?.base_cost,
    });

    let requestedSellingPrice = null;
    let appliedSellingPrice = toMoney(variant.price, 0);
    let floorMinSp = 0;
    let floorEnforced = false;
    let enforcementMode = null;

    if (hasMinSp || hasSellingPrice || hasCostFieldUpdate) {
      const rawSellingPrice =
        body.selling_price !== undefined
          ? body.selling_price
          : body.sellingPrice !== undefined
            ? body.sellingPrice
            : body.min_sp !== undefined
              ? body.min_sp
              : body.minSp !== undefined
                ? body.minSp
                : variant.price;
      const sellingPrice = Number(rawSellingPrice);
      if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
        return res.status(400).json({
          success: false,
          message: "selling_price must be a non-negative number",
        });
      }
      const safeSellingPrice = toMoney(sellingPrice, 0);
      requestedSellingPrice = safeSellingPrice;
      appliedSellingPrice = safeSellingPrice;
      floorMinSp = 0;
      floorEnforced = false;
      enforcementMode = "direct";

      if (existingPricing) {
        existingPricing.min_selling_price = safeSellingPrice;
        if (base.basePrice > 0) {
          existingPricing.base_cost = base.basePrice;
        }
        if (hasVariantIdColumn && !existingPricing.variant_id) {
          existingPricing.variant_id = variantId;
        }
        if (!existingPricing.sku && variant.sku) {
          existingPricing.sku = variant.sku;
        }
        await existingPricing.save();
      } else {
        const createPayload = {
          sku: variant.sku || variantId,
          base_cost: base.basePrice > 0 ? base.basePrice : 0,
          min_selling_price: safeSellingPrice,
          gst_percentage: 18,
        };
        if (hasVariantIdColumn) {
          createPayload.variant_id = variantId;
        }
        await SupplierPricing.create(createPayload);
      }

      const currentVariantPrice = toMoney(variant.price, 0);
      if (Math.abs(currentVariantPrice - safeSellingPrice) > 0.0001) {
        variant.price = safeSellingPrice;
        await variant.save();
      }
    }

    let updatedLock = null;
    if (hasLock) {
      const lockInput =
        body.is_locked !== undefined ? body.is_locked : body.isLocked;
      const isLocked = parseBooleanInput(lockInput);
      if (isLocked === null) {
        return res.status(400).json({
          success: false,
          message: "is_locked must be true or false",
        });
      }

      const currentConfig = await loadSmartPricingConfig();
      const nextConfig = {
        ...currentConfig,
        productOverrides: { ...currentConfig.productOverrides },
      };
      if (isLocked) {
        nextConfig.productOverrides[variantId] = { isLocked: true };
      } else {
        delete nextConfig.productOverrides[variantId];
      }

      const actorId = req.user?.userId || null;
      const saved = await saveSmartPricingConfig(nextConfig, actorId);
      updatedLock = Boolean(saved.productOverrides?.[variantId]?.isLocked);
    }

    return res.status(200).json({
      success: true,
      message: "Product pricing updated successfully",
      data: {
        variant_id: variantId,
        base_price: base.basePrice,
        transfer_price: nextTransferPrice,
        courier_charge: nextCourierCharge,
        platform_fee: nextPlatformFee,
        requested_selling_price: requestedSellingPrice,
        applied_selling_price: appliedSellingPrice,
        min_sp_floor: floorMinSp,
        was_floor_enforced: floorEnforced,
        enforcement_mode: enforcementMode,
        selling_price: appliedSellingPrice,
        min_sp_updated: hasMinSp || hasCostFieldUpdate,
        cost_fields_updated: hasCostFieldUpdate,
        is_locked: updatedLock,
      },
    });
  } catch (error) {
    console.error("updateSmartPricingProduct error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update product pricing",
    });
  }
}
