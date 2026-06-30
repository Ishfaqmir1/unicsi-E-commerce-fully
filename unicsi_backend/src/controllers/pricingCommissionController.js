import { Op, QueryTypes } from "sequelize";

import sequelize from "../config/database.js";
import {
  Category,
  PlatformSetting,
  Supplier,
  User,
} from "../models/index.js";

const GLOBAL_RATES_KEY = "PRICING_GLOBAL_COMMISSION_CONFIG";
const CATEGORY_POLICY_KEY = "PRICING_CATEGORY_POLICY_CONFIG";
const SUPPLIER_OVERRIDE_KEY = "PRICING_SUPPLIER_OVERRIDES_CONFIG";
const PRICING_AUDIT_KEY = "PRICING_COMMISSION_AUDIT_LOG";
const SMART_PRICING_KEY = "SMART_PRICING_ENGINE_CONFIG";

const DEFAULT_GLOBAL_RATES = Object.freeze({
  base_commission_pct: 12.5,
  payment_gateway_pct: 1.5,
  logistics_pct: 2.0,
});

const DEFAULT_CATEGORY_POLICY = Object.freeze({
  commission_pct: 13,
  floor_pct: 18,
  ceiling_pct: 45,
  enforcement: "hard",
});

const MAX_AUDIT_ROWS = 200;
const MAX_LIMIT = 200;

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

function normalizeBoolean(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "y"].includes(normalized)) return true;
    if (["false", "0", "no", "n"].includes(normalized)) return false;
  }
  return null;
}

function parseIsoDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function normalizeDateOnly(value) {
  const date = parseIsoDate(value);
  if (!date) return null;
  return date.toISOString().slice(0, 10);
}

function normalizeGlobalRates(input) {
  const source = input && typeof input === "object" ? input : {};
  const base = clamp(
    toMoney(source.base_commission_pct, DEFAULT_GLOBAL_RATES.base_commission_pct),
    0,
    100,
  );
  const pg = clamp(
    toMoney(source.payment_gateway_pct, DEFAULT_GLOBAL_RATES.payment_gateway_pct),
    0,
    100,
  );
  const logistics = clamp(
    toMoney(source.logistics_pct, DEFAULT_GLOBAL_RATES.logistics_pct),
    0,
    100,
  );

  return {
    base_commission_pct: base,
    payment_gateway_pct: pg,
    logistics_pct: logistics,
    total_default_rate_pct: toMoney(base + pg + logistics, 0),
  };
}

function normalizeCategoryPolicyEntry(input, fallback = DEFAULT_CATEGORY_POLICY) {
  const source = input && typeof input === "object" ? input : {};
  const commissionPct = clamp(
    toMoney(
      source.commission_pct,
      fallback.commission_pct ?? DEFAULT_CATEGORY_POLICY.commission_pct,
    ),
    0,
    100,
  );
  const floorPct = clamp(
    toMoney(source.floor_pct, fallback.floor_pct ?? DEFAULT_CATEGORY_POLICY.floor_pct),
    0,
    200,
  );
  const ceilingPct = clamp(
    toMoney(
      source.ceiling_pct,
      fallback.ceiling_pct ?? DEFAULT_CATEGORY_POLICY.ceiling_pct,
    ),
    floorPct,
    300,
  );
  const enforcement =
    normalizeText(source.enforcement).toLowerCase() === "soft" ? "soft" : "hard";

  return {
    commission_pct: commissionPct,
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

function normalizeSupplierOverrides(input) {
  const source = input && typeof input === "object" ? input : {};
  const result = {};
  for (const [supplierId, value] of Object.entries(source)) {
    if (!supplierId || !value || typeof value !== "object") continue;
    const commissionPct = clamp(
      toMoney(value.commission_pct, DEFAULT_CATEGORY_POLICY.commission_pct),
      0,
      100,
    );
    const note = normalizeText(value.note);
    const active = normalizeBoolean(value.active);
    result[String(supplierId)] = {
      commission_pct: commissionPct,
      note,
      active: active === null ? true : active,
      start_date: normalizeDateOnly(value.start_date),
      end_date: normalizeDateOnly(value.end_date),
      updated_at: value.updated_at || null,
      updated_by: value.updated_by || null,
    };
  }
  return result;
}

function resolveOverrideStatus(override) {
  if (!override?.active) return "inactive";
  const now = new Date();
  const start = parseIsoDate(override.start_date);
  const end = parseIsoDate(override.end_date);
  if (start && start.getTime() > now.getTime()) return "scheduled";
  if (end && end.getTime() < now.getTime()) return "expired";
  return "active";
}

async function getSettingRow(settingKey) {
  return PlatformSetting.findOne({ where: { setting_key: settingKey } });
}

async function loadSettingValue(settingKey, fallbackValue, normalizeFn) {
  const row = await getSettingRow(settingKey);
  const raw = row?.setting_value;
  if (!normalizeFn) return raw ?? fallbackValue;
  return normalizeFn(raw ?? fallbackValue);
}

async function saveSettingValue(settingKey, value, description) {
  const row = await getSettingRow(settingKey);
  if (!row) {
    await PlatformSetting.create({
      setting_key: settingKey,
      setting_value: value,
      description,
    });
    return value;
  }
  row.setting_value = value;
  if (!row.description && description) {
    row.description = description;
  }
  await row.save();
  return value;
}

async function loadAuditLog() {
  const value = await loadSettingValue(PRICING_AUDIT_KEY, [], (input) =>
    Array.isArray(input) ? input : [],
  );
  return value;
}

async function appendAuditLog(entry) {
  const current = await loadAuditLog();
  const next = [entry, ...current].slice(0, MAX_AUDIT_ROWS);
  await saveSettingValue(
    PRICING_AUDIT_KEY,
    next,
    "Pricing and commission change audit log",
  );
  return next;
}

function formatAuditRate(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  return `${toMoney(value, 0)}%`;
}

function buildAuditRow(raw) {
  const before = raw?.before ?? null;
  const after = raw?.after ?? null;
  return {
    type: normalizeText(raw?.type) || "UPDATE",
    scope: normalizeText(raw?.scope) || "pricing",
    label: normalizeText(raw?.label) || "Rate update",
    before: before === null ? "-" : formatAuditRate(before),
    after: after === null ? "-" : formatAuditRate(after),
    note: normalizeText(raw?.note) || "",
    changed_at: raw?.changed_at || null,
    changed_by: normalizeText(raw?.changed_by) || "System",
  };
}

function parseSearch(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function normalizeWeekStart(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function getRecentWeekStarts(count = 8) {
  const todayUtc = new Date();
  const anchor = new Date(
    Date.UTC(
      todayUtc.getUTCFullYear(),
      todayUtc.getUTCMonth(),
      todayUtc.getUTCDate(),
    ),
  );
  const day = anchor.getUTCDay();
  const diffToMonday = (day + 6) % 7;
  anchor.setUTCDate(anchor.getUTCDate() - diffToMonday);

  const weeks = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const weekStart = new Date(anchor);
    weekStart.setUTCDate(anchor.getUTCDate() - index * 7);
    weeks.push(weekStart.toISOString().slice(0, 10));
  }
  return weeks;
}

function computeMarginPct(price, cost) {
  const safePrice = toFiniteNumber(price, 0);
  const safeCost = toFiniteNumber(cost, 0);
  if (safeCost <= 0) return null;
  return toMoney(((safePrice - safeCost) / safeCost) * 100, 0);
}

function clampPercent(value) {
  return clamp(toMoney(value, 0), 0, 100);
}

async function loadSmartPricingCategoryRules() {
  const setting = await loadSettingValue(
    SMART_PRICING_KEY,
    {},
    (input) => (input && typeof input === "object" ? input : {}),
  );
  const source =
    setting?.categoryRules && typeof setting.categoryRules === "object"
      ? setting.categoryRules
      : {};
  const map = {};
  for (const [categoryId, value] of Object.entries(source)) {
    if (!value || typeof value !== "object") continue;
    map[String(categoryId)] = {
      floor_pct: clamp(toMoney(value.floorPct, DEFAULT_CATEGORY_POLICY.floor_pct), 0, 200),
      ceiling_pct: clamp(
        toMoney(value.ceilingPct, DEFAULT_CATEGORY_POLICY.ceiling_pct),
        0,
        300,
      ),
    };
  }
  return map;
}

function normalizeSmartPricingSettingValue(input) {
  const source = input && typeof input === "object" ? input : {};
  const categoryRules =
    source.categoryRules && typeof source.categoryRules === "object"
      ? { ...source.categoryRules }
      : {};
  const productOverrides =
    source.productOverrides && typeof source.productOverrides === "object"
      ? source.productOverrides
      : {};

  return {
    ...source,
    defaultFloorPct: clamp(
      toMoney(
        source.defaultFloorPct ?? source.default_floor_pct ?? DEFAULT_CATEGORY_POLICY.floor_pct,
        DEFAULT_CATEGORY_POLICY.floor_pct,
      ),
      0,
      200,
    ),
    defaultSuggestedMarkupPct: clamp(
      toMoney(
        source.defaultSuggestedMarkupPct ??
          source.default_suggested_markup_pct ??
          DEFAULT_GLOBAL_RATES.base_commission_pct + DEFAULT_CATEGORY_POLICY.floor_pct,
        DEFAULT_GLOBAL_RATES.base_commission_pct + DEFAULT_CATEGORY_POLICY.floor_pct,
      ),
      0,
      300,
    ),
    categoryRules,
    productOverrides,
  };
}

async function syncCategoryPolicyToSmartPricing(categoryId, policy, actorId) {
  if (!categoryId || !policy) return null;
  const row = await getSettingRow(SMART_PRICING_KEY);
  const currentValue = normalizeSmartPricingSettingValue(row?.setting_value);

  const floorPct = clamp(toMoney(policy.floor_pct, DEFAULT_CATEGORY_POLICY.floor_pct), 0, 200);
  const ceilingPct = clamp(
    toMoney(policy.ceiling_pct, DEFAULT_CATEGORY_POLICY.ceiling_pct),
    floorPct,
    300,
  );

  currentValue.categoryRules[String(categoryId)] = {
    floorPct,
    ceilingPct,
  };
  currentValue.updated_at = new Date().toISOString();
  currentValue.updated_by = actorId || null;

  await saveSettingValue(
    SMART_PRICING_KEY,
    currentValue,
    "Smart pricing engine configuration and overrides",
  );
  return currentValue.categoryRules[String(categoryId)];
}

async function fetchSkuCoverageByCategory() {
  const rows = await sequelize.query(
    `
      SELECT
        p.category_id,
        COUNT(pv.variant_id)::int AS sku_count
      FROM products p
      INNER JOIN product_variants pv
        ON pv.product_id = p.product_id
      WHERE p.approval_status = 'approved'
        AND p.lifecycle_status = 'active'
        AND pv.is_active = TRUE
      GROUP BY p.category_id
    `,
    { type: QueryTypes.SELECT },
  );

  const map = new Map();
  for (const row of rows) {
    map.set(String(row.category_id || "uncategorized"), Number(row.sku_count) || 0);
  }
  return map;
}

async function fetchGmvByCategory(fromDate) {
  const rows = await sequelize.query(
    `
      SELECT
        p.category_id,
        COALESCE(SUM(COALESCE(soi.price, 0) * COALESCE(soi.quantity, 1)), 0)::float AS gmv
      FROM shopify_order_items soi
      INNER JOIN shopify_orders so
        ON so.order_id = soi.order_id
      INNER JOIN products p
        ON p.product_id = soi.product_id
      WHERE so.created_at >= :fromDate
        AND so.status NOT IN ('Cancelled', 'Refunded')
      GROUP BY p.category_id
    `,
    {
      replacements: { fromDate: fromDate.toISOString() },
      type: QueryTypes.SELECT,
    },
  );

  const map = new Map();
  let total = 0;
  for (const row of rows) {
    const gmv = toMoney(row.gmv, 0);
    const key = String(row.category_id || "uncategorized");
    map.set(key, gmv);
    total += gmv;
  }
  return { map, total: toMoney(total, 0) };
}

async function fetchCategoryMarginSnapshot(fromDate) {
  const rows = await sequelize.query(
    `
      SELECT
        p.category_id,
        COALESCE(soi.price, 0)::float AS price,
        COALESCE(soi.cost_price, 0)::float AS cost_price,
        COALESCE(soi.quantity, 1)::int AS quantity
      FROM shopify_order_items soi
      INNER JOIN shopify_orders so
        ON so.order_id = soi.order_id
      INNER JOIN products p
        ON p.product_id = soi.product_id
      WHERE so.created_at >= :fromDate
        AND so.status NOT IN ('Cancelled', 'Refunded')
    `,
    {
      replacements: { fromDate: fromDate.toISOString() },
      type: QueryTypes.SELECT,
    },
  );

  const grouped = new Map();
  for (const row of rows) {
    const key = String(row.category_id || "uncategorized");
    const marginPct = computeMarginPct(row.price, row.cost_price);
    const quantity = Math.max(1, Number(row.quantity) || 1);
    if (marginPct === null) continue;

    const current = grouped.get(key) || {
      weightedSum: 0,
      totalQty: 0,
    };
    current.weightedSum += marginPct * quantity;
    current.totalQty += quantity;
    grouped.set(key, current);
  }

  const result = new Map();
  for (const [categoryId, value] of grouped.entries()) {
    const avg = value.totalQty > 0 ? value.weightedSum / value.totalQty : 0;
    result.set(categoryId, clampPercent(avg));
  }
  return result;
}

async function fetchCategoryTrend8Weeks() {
  const weekStarts = getRecentWeekStarts(8);
  const fromDate = new Date(`${weekStarts[0]}T00:00:00.000Z`);
  const rows = await sequelize.query(
    `
      SELECT
        p.category_id,
        DATE_TRUNC('week', so.created_at)::date AS week_start,
        COALESCE(SUM(COALESCE(soi.price, 0) * COALESCE(soi.quantity, 1)), 0)::float AS gmv
      FROM shopify_order_items soi
      INNER JOIN shopify_orders so
        ON so.order_id = soi.order_id
      INNER JOIN products p
        ON p.product_id = soi.product_id
      WHERE so.created_at >= :fromDate
        AND so.status NOT IN ('Cancelled', 'Refunded')
      GROUP BY p.category_id, DATE_TRUNC('week', so.created_at)::date
      ORDER BY DATE_TRUNC('week', so.created_at)::date ASC
    `,
    {
      replacements: { fromDate: fromDate.toISOString() },
      type: QueryTypes.SELECT,
    },
  );

  const buckets = new Map();
  for (const row of rows) {
    const key = String(row.category_id || "uncategorized");
    const weekStart = normalizeWeekStart(row.week_start);
    if (!weekStart) continue;
    const weekMap = buckets.get(key) || new Map();
    weekMap.set(weekStart, toMoney(row.gmv, 0));
    buckets.set(key, weekMap);
  }
  return { buckets, weekStarts };
}

async function buildCategoryMatrix() {
  const [
    categories,
    globalRates,
    categoryPolicies,
    smartPricingRules,
    skuCountMap,
    gmv30d,
    margin60dMap,
    trend8wData,
  ] = await Promise.all([
    Category.findAll({
      where: { is_active: true },
      attributes: ["id", "name"],
      raw: true,
      order: [["name", "ASC"]],
    }),
    loadSettingValue(GLOBAL_RATES_KEY, DEFAULT_GLOBAL_RATES, normalizeGlobalRates),
    loadSettingValue(CATEGORY_POLICY_KEY, {}, normalizeCategoryPolicies),
    loadSmartPricingCategoryRules(),
    fetchSkuCoverageByCategory(),
    fetchGmvByCategory(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
    fetchCategoryMarginSnapshot(new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)),
    fetchCategoryTrend8Weeks(),
  ]);

  const categoryIdSet = new Set([
    ...categories.map((category) => String(category.id)),
    ...skuCountMap.keys(),
    ...Object.keys(categoryPolicies),
  ]);

  const categoryNameMap = new Map(
    categories.map((category) => [String(category.id), String(category.name || "Uncategorized")]),
  );

  const rows = Array.from(categoryIdSet)
    .map((categoryId) => {
      const skuCount = skuCountMap.get(categoryId) || 0;
      const gmv = gmv30d.map.get(categoryId) || 0;
      const gmvShare = gmv30d.total > 0 ? (gmv / gmv30d.total) * 100 : 0;
      const avgMargin = margin60dMap.get(categoryId);
      const smartRule = smartPricingRules[categoryId] || null;
      const fallback = {
        commission_pct:
          avgMargin !== undefined ? clampPercent(avgMargin) : globalRates.base_commission_pct,
        floor_pct: smartRule?.floor_pct ?? DEFAULT_CATEGORY_POLICY.floor_pct,
        ceiling_pct:
          smartRule?.ceiling_pct ?? Math.max(DEFAULT_CATEGORY_POLICY.ceiling_pct, smartRule?.floor_pct || 0),
        enforcement: DEFAULT_CATEGORY_POLICY.enforcement,
      };
      const policy = normalizeCategoryPolicyEntry(
        categoryPolicies[categoryId] || fallback,
        fallback,
      );

      const trendByWeek = trend8wData.buckets.get(categoryId) || new Map();
      const trendBase = trend8wData.weekStarts.map(
        (weekStart) => toMoney(trendByWeek.get(weekStart), 0),
      );
      const trendMax = Math.max(...trendBase, 0);
      const trend = trendBase.map((value) => {
        if (trendMax <= 0) return 0;
        return clampPercent((value / trendMax) * 100);
      });

      return {
        category_id: categoryId,
        category_name: categoryNameMap.get(categoryId) || "Uncategorized",
        commission_pct: clampPercent(policy.commission_pct),
        gmv_share_pct: clampPercent(gmvShare),
        floor_pct: policy.floor_pct,
        ceiling_pct: policy.ceiling_pct,
        enforcement: policy.enforcement,
        skus: skuCount,
        trend_8w: trend,
      };
    })
    .sort((left, right) => right.skus - left.skus);

  const totalSkus = rows.reduce((sum, row) => sum + row.skus, 0);
  const avgCommission =
    rows.length > 0
      ? rows.reduce((sum, row) => sum + row.commission_pct, 0) / rows.length
      : 0;
  const highestTake = rows.reduce(
    (top, row) => (row.commission_pct > top.commission_pct ? row : top),
    rows[0] || {
      category_name: "-",
      commission_pct: 0,
    },
  );

  return {
    rows,
    summary: {
      categories: rows.length,
      avg_commission_pct: toMoney(avgCommission, 0),
      skus_covered: totalSkus,
      highest_take_pct: toMoney(highestTake.commission_pct || 0, 0),
      highest_take_category: highestTake.category_name || "-",
    },
  };
}

async function fetchMarginBreaches30d(categoryPolicyMap) {
  const fromDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const rows = await sequelize.query(
    `
      SELECT
        so.created_at,
        p.category_id,
        c.name AS category_name,
        p.title AS product_title,
        COALESCE(soi.sku, soi.supplier_sku) AS sku,
        COALESCE(soi.price, 0)::float AS price,
        COALESCE(soi.cost_price, 0)::float AS cost_price,
        COALESCE(soi.quantity, 1)::int AS quantity,
        u.name AS dropshipper_name
      FROM shopify_order_items soi
      INNER JOIN shopify_orders so
        ON so.order_id = soi.order_id
      LEFT JOIN products p
        ON p.product_id = soi.product_id
      LEFT JOIN categories c
        ON c.id = p.category_id
      LEFT JOIN "Users" u
        ON u.user_id = so.dropshipper_id
      WHERE so.created_at >= :fromDate
        AND so.status NOT IN ('Cancelled', 'Refunded')
    `,
    {
      replacements: { fromDate: fromDate.toISOString() },
      type: QueryTypes.SELECT,
    },
  );

  const breachesByCategory = new Map();
  const listingBreaches = [];

  for (const row of rows) {
    const categoryId = String(row.category_id || "uncategorized");
    const policy = categoryPolicyMap[categoryId] || DEFAULT_CATEGORY_POLICY;
    const marginPct = computeMarginPct(row.price, row.cost_price);
    if (marginPct === null) continue;
    if (marginPct + 0.0001 >= toFiniteNumber(policy.floor_pct, DEFAULT_CATEGORY_POLICY.floor_pct)) {
      continue;
    }

    breachesByCategory.set(categoryId, (breachesByCategory.get(categoryId) || 0) + 1);
    listingBreaches.push({
      category_id: categoryId,
      category_name: normalizeText(row.category_name) || "Uncategorized",
      product_name: normalizeText(row.product_title) || "Untitled product",
      sku: normalizeText(row.sku) || "-",
      dropshipper_name: normalizeText(row.dropshipper_name) || "Unknown dropshipper",
      actual_margin_pct: toMoney(marginPct, 0),
      floor_pct: toMoney(policy.floor_pct, DEFAULT_CATEGORY_POLICY.floor_pct),
      occurred_at: row.created_at,
      gap_pct: toMoney(
        toFiniteNumber(policy.floor_pct, DEFAULT_CATEGORY_POLICY.floor_pct) - marginPct,
        0,
      ),
      enforcement:
        normalizeText(policy.enforcement).toLowerCase() === "soft" ? "soft" : "hard",
    });
  }

  listingBreaches.sort((left, right) => right.gap_pct - left.gap_pct);
  return {
    byCategory: breachesByCategory,
    topListings: listingBreaches.slice(0, 10),
    totalBreaches: listingBreaches.length,
  };
}

async function getActorLabel(userId, fallbackEmail) {
  if (!userId) return normalizeText(fallbackEmail) || "System";
  const user = await User.findOne({
    where: { user_id: userId },
    attributes: ["name", "email"],
    raw: true,
  });
  return normalizeText(user?.name) || normalizeText(user?.email) || normalizeText(fallbackEmail) || "System";
}

export async function getGlobalCommissionOverview(req, res) {
  try {
    const [rates, suppliersCount, skusCovered, auditRows, mtdGmvRow, blendedRows] = await Promise.all([
      loadSettingValue(GLOBAL_RATES_KEY, DEFAULT_GLOBAL_RATES, normalizeGlobalRates),
      Supplier.count({
        where: { account_status: { [Op.ne]: "blocked" } },
      }),
      sequelize.query(
        `
          SELECT COUNT(pv.variant_id)::int AS sku_count
          FROM product_variants pv
          INNER JOIN products p
            ON p.product_id = pv.product_id
          WHERE p.approval_status = 'approved'
            AND p.lifecycle_status = 'active'
            AND pv.is_active = TRUE
        `,
        { type: QueryTypes.SELECT },
      ),
      loadAuditLog(),
      sequelize.query(
        `
          SELECT COALESCE(SUM(COALESCE(total_price, 0)), 0)::float AS gmv
          FROM shopify_orders
          WHERE created_at >= DATE_TRUNC('month', NOW())
            AND status NOT IN ('Cancelled', 'Refunded')
        `,
        { type: QueryTypes.SELECT },
      ),
      sequelize.query(
        `
          SELECT
            DATE_TRUNC('week', created_at)::date AS week_start,
            COALESCE(SUM(COALESCE(total_price, 0)), 0)::float AS gmv,
            COALESCE(SUM(COALESCE(platform_margin, 0)), 0)::float AS platform_margin
          FROM shopify_orders
          WHERE created_at >= NOW() - INTERVAL '84 days'
            AND status NOT IN ('Cancelled', 'Refunded')
          GROUP BY DATE_TRUNC('week', created_at)::date
          ORDER BY DATE_TRUNC('week', created_at)::date ASC
        `,
        { type: QueryTypes.SELECT },
      ),
    ]);

    const totalRate = rates.total_default_rate_pct;
    const mtdGmv = toMoney(mtdGmvRow?.[0]?.gmv, 0);
    const liveRevenue = toMoney((mtdGmv * totalRate) / 100, 0);
    const draftRevenue = liveRevenue;

    const blendedSeries = blendedRows.map((row) => {
      const gmv = toMoney(row.gmv, 0);
      const margin = toMoney(row.platform_margin, 0);
      const ratePct = gmv > 0 ? toMoney((margin / gmv) * 100, 0) : 0;
      return {
        week_start: normalizeWeekStart(row.week_start),
        rate_pct: clampPercent(ratePct),
      };
    });

    const currentBlend = blendedSeries[blendedSeries.length - 1]?.rate_pct || totalRate;
    const priorBlend = blendedSeries[0]?.rate_pct || currentBlend;
    const deltaPp = toMoney(currentBlend - priorBlend, 0);

    return res.status(200).json({
      success: true,
      data: {
        generated_at: new Date().toISOString(),
        summary: {
          base_commission_pct: rates.base_commission_pct,
          payment_gateway_pct: rates.payment_gateway_pct,
          logistics_pct: rates.logistics_pct,
          total_default_rate_pct: totalRate,
          suppliers_covered: Number(suppliersCount) || 0,
          skus_covered: Number(skusCovered?.[0]?.sku_count) || 0,
        },
        rates,
        impact: {
          mtd_gmv: mtdGmv,
          live_rate_pct: totalRate,
          draft_rate_pct: totalRate,
          live_estimated_revenue: liveRevenue,
          draft_estimated_revenue: draftRevenue,
          net_monthly_delta: toMoney(draftRevenue - liveRevenue, 0),
        },
        blended_take: {
          current_pct: clampPercent(currentBlend),
          prior_pct: clampPercent(priorBlend),
          delta_pp: deltaPp,
          series: blendedSeries,
        },
        recent_changes: auditRows.slice(0, 8).map(buildAuditRow),
      },
    });
  } catch (error) {
    console.error("getGlobalCommissionOverview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch global commission overview",
    });
  }
}

export async function updateGlobalCommissionRates(req, res) {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const hasAny =
      body.base_commission_pct !== undefined ||
      body.payment_gateway_pct !== undefined ||
      body.logistics_pct !== undefined;
    if (!hasAny) {
      return res.status(400).json({
        success: false,
        message:
          "At least one field is required: base_commission_pct, payment_gateway_pct, logistics_pct",
      });
    }

    const current = await loadSettingValue(
      GLOBAL_RATES_KEY,
      DEFAULT_GLOBAL_RATES,
      normalizeGlobalRates,
    );
    const next = normalizeGlobalRates({
      base_commission_pct:
        body.base_commission_pct !== undefined
          ? body.base_commission_pct
          : current.base_commission_pct,
      payment_gateway_pct:
        body.payment_gateway_pct !== undefined
          ? body.payment_gateway_pct
          : current.payment_gateway_pct,
      logistics_pct:
        body.logistics_pct !== undefined ? body.logistics_pct : current.logistics_pct,
    });

    await saveSettingValue(
      GLOBAL_RATES_KEY,
      next,
      "Global pricing and commission defaults",
    );

    const actorId = req.user?.userId || null;
    const actor = await getActorLabel(actorId, req.user?.email);
    const note = normalizeText(body.note) || "Global rate update";

    const changes = [
      {
        key: "base_commission_pct",
        label: "Base commission",
      },
      {
        key: "payment_gateway_pct",
        label: "Payment gateway",
      },
      {
        key: "logistics_pct",
        label: "Logistics",
      },
    ];

    for (const change of changes) {
      if (toMoney(current[change.key], 0) === toMoney(next[change.key], 0)) continue;
      await appendAuditLog({
        type: "BASE",
        scope: "global",
        label: change.label,
        before: current[change.key],
        after: next[change.key],
        note,
        changed_at: new Date().toISOString(),
        changed_by: actor,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Global rates updated successfully",
      data: {
        rates: next,
      },
    });
  } catch (error) {
    console.error("updateGlobalCommissionRates error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update global commission rates",
    });
  }
}

export async function getCategoryPricingOverview(req, res) {
  try {
    const search = parseSearch(req.query.search);
    const matrix = await buildCategoryMatrix();
    const filteredRows = search
      ? matrix.rows.filter((row) => row.category_name.toLowerCase().includes(search))
      : matrix.rows;

    return res.status(200).json({
      success: true,
      data: {
        generated_at: new Date().toISOString(),
        summary: matrix.summary,
        rows: filteredRows,
      },
    });
  } catch (error) {
    console.error("getCategoryPricingOverview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch category pricing overview",
    });
  }
}

async function updateCategoryPolicyInternal(req, res, options = { scope: "category" }) {
  const categoryId = normalizeText(req.params.category_id);
  if (!categoryId || categoryId === "uncategorized") {
    return res.status(400).json({
      success: false,
      message: "Valid category_id is required",
    });
  }

  const category = await Category.findOne({
    where: { id: categoryId },
    attributes: ["id", "name"],
    raw: true,
  });
  if (!category) {
    return res.status(404).json({
      success: false,
      message: "Category not found",
    });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const hasAny =
    body.commission_pct !== undefined ||
    body.floor_pct !== undefined ||
    body.ceiling_pct !== undefined ||
    body.enforcement !== undefined;
  if (!hasAny) {
    return res.status(400).json({
      success: false,
      message:
        "At least one field is required: commission_pct, floor_pct, ceiling_pct, enforcement",
    });
  }

  if (body.commission_pct !== undefined) {
    const commission = Number(body.commission_pct);
    if (!Number.isFinite(commission) || commission < 0 || commission > 100) {
      return res.status(400).json({
        success: false,
        message: "commission_pct must be a valid number between 0 and 100",
      });
    }
  }
  if (body.floor_pct !== undefined) {
    const floor = Number(body.floor_pct);
    if (!Number.isFinite(floor) || floor < 0 || floor > 200) {
      return res.status(400).json({
        success: false,
        message: "floor_pct must be a valid number between 0 and 200",
      });
    }
  }
  if (body.ceiling_pct !== undefined) {
    const ceiling = Number(body.ceiling_pct);
    if (!Number.isFinite(ceiling) || ceiling < 0 || ceiling > 300) {
      return res.status(400).json({
        success: false,
        message: "ceiling_pct must be a valid number between 0 and 300",
      });
    }
  }
  if (body.enforcement !== undefined) {
    const normalized = normalizeText(body.enforcement).toLowerCase();
    if (!["hard", "soft"].includes(normalized)) {
      return res.status(400).json({
        success: false,
        message: "enforcement must be either hard or soft",
      });
    }
  }

  const currentMap = await loadSettingValue(
    CATEGORY_POLICY_KEY,
    {},
    normalizeCategoryPolicies,
  );
  const existing = normalizeCategoryPolicyEntry(
    currentMap[categoryId] || DEFAULT_CATEGORY_POLICY,
  );
  const proposedFloor =
    body.floor_pct !== undefined ? Number(body.floor_pct) : Number(existing.floor_pct);
  const proposedCeiling =
    body.ceiling_pct !== undefined
      ? Number(body.ceiling_pct)
      : Number(existing.ceiling_pct);
  if (
    Number.isFinite(proposedFloor) &&
    Number.isFinite(proposedCeiling) &&
    proposedCeiling < proposedFloor
  ) {
    return res.status(400).json({
      success: false,
      message: "ceiling_pct must be greater than or equal to floor_pct",
    });
  }
  const next = normalizeCategoryPolicyEntry({
    commission_pct:
      body.commission_pct !== undefined ? body.commission_pct : existing.commission_pct,
    floor_pct: body.floor_pct !== undefined ? body.floor_pct : existing.floor_pct,
    ceiling_pct: body.ceiling_pct !== undefined ? body.ceiling_pct : existing.ceiling_pct,
    enforcement:
      body.enforcement !== undefined ? body.enforcement : existing.enforcement,
  });

  const nextMap = {
    ...currentMap,
    [categoryId]: next,
  };
  await saveSettingValue(
    CATEGORY_POLICY_KEY,
    nextMap,
    "Category-wise pricing and margin policy",
  );

  const actorId = req.user?.userId || null;
  let smartRule = null;
  try {
    smartRule = await syncCategoryPolicyToSmartPricing(categoryId, next, actorId);
  } catch (syncError) {
    try {
      await saveSettingValue(
        CATEGORY_POLICY_KEY,
        currentMap,
        "Category-wise pricing and margin policy",
      );
    } catch (rollbackError) {
      console.error("Failed to rollback category policy after sync error:", rollbackError);
    }
    throw syncError;
  }

  const actor = await getActorLabel(actorId, req.user?.email);
  const note =
    normalizeText(body.note) ||
    (options.scope === "margins" ? "Margin cap update" : "Category pricing update");

  const diffItems = [
    { key: "commission_pct", type: "CAT", label: `${category.name} commission` },
    { key: "floor_pct", type: "MAR", label: `${category.name} floor` },
    { key: "ceiling_pct", type: "MAR", label: `${category.name} ceiling` },
  ];

  for (const item of diffItems) {
    if (toMoney(existing[item.key], 0) === toMoney(next[item.key], 0)) continue;
    await appendAuditLog({
      type: item.type,
      scope: options.scope,
      label: item.label,
      before: existing[item.key],
      after: next[item.key],
      note,
      changed_at: new Date().toISOString(),
      changed_by: actor,
    });
  }

  if (existing.enforcement !== next.enforcement) {
    await appendAuditLog({
      type: "MAR",
      scope: options.scope,
      label: `${category.name} enforcement`,
      before: existing.enforcement === "hard" ? 1 : 0,
      after: next.enforcement === "hard" ? 1 : 0,
      note: `${note} (${existing.enforcement} -> ${next.enforcement})`,
      changed_at: new Date().toISOString(),
      changed_by: actor,
    });
  }

  return res.status(200).json({
    success: true,
    message: "Category policy updated successfully",
    data: {
      category_id: categoryId,
      category_name: category.name,
      policy: next,
      smart_pricing_rule: smartRule,
    },
  });
}

export async function updateCategoryPricingRule(req, res) {
  try {
    return await updateCategoryPolicyInternal(req, res, { scope: "category" });
  } catch (error) {
    console.error("updateCategoryPricingRule error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update category pricing rule",
    });
  }
}

export async function getMarginCapsOverview(req, res) {
  try {
    const matrix = await buildCategoryMatrix();
    const categoryPolicyMap = matrix.rows.reduce((acc, row) => {
      acc[row.category_id] = {
        commission_pct: row.commission_pct,
        floor_pct: row.floor_pct,
        ceiling_pct: row.ceiling_pct,
        enforcement: row.enforcement,
      };
      return acc;
    }, {});

    const breaches = await fetchMarginBreaches30d(categoryPolicyMap);
    const rows = matrix.rows.map((row) => ({
      ...row,
      breaches_30d: breaches.byCategory.get(row.category_id) || 0,
    }));

    const avgFloor =
      rows.length > 0
        ? rows.reduce((sum, row) => sum + row.floor_pct, 0) / rows.length
        : 0;
    const avgCeiling =
      rows.length > 0
        ? rows.reduce((sum, row) => sum + row.ceiling_pct, 0) / rows.length
        : 0;
    const hardEnforced = rows.filter((row) => row.enforcement === "hard").length;

    return res.status(200).json({
      success: true,
      data: {
        generated_at: new Date().toISOString(),
        summary: {
          avg_floor_pct: toMoney(avgFloor, 0),
          avg_ceiling_pct: toMoney(avgCeiling, 0),
          hard_enforced: hardEnforced,
          category_count: rows.length,
          breaches_30d: breaches.totalBreaches,
        },
        rows,
        top_blocked_listings: breaches.topListings.map((item) => ({
          category_id: item.category_id,
          category_name: item.category_name,
          product_name: item.product_name,
          sku: item.sku,
          dropshipper_name: item.dropshipper_name,
          actual_margin_pct: item.actual_margin_pct,
          floor_pct: item.floor_pct,
          occurred_at: item.occurred_at,
          enforcement: item.enforcement,
        })),
      },
    });
  } catch (error) {
    console.error("getMarginCapsOverview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch margin caps overview",
    });
  }
}

export async function updateMarginCapRule(req, res) {
  try {
    return await updateCategoryPolicyInternal(req, res, { scope: "margins" });
  } catch (error) {
    console.error("updateMarginCapRule error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update margin cap rule",
    });
  }
}

export async function getSupplierOverrideOverview(req, res) {
  try {
    const search = parseSearch(req.query.search);
    const page = toPositiveInt(req.query.page, 1);
    const limit = clamp(toPositiveInt(req.query.limit, 20), 1, MAX_LIMIT);

    const [globalRates, overridesMap, suppliers] = await Promise.all([
      loadSettingValue(GLOBAL_RATES_KEY, DEFAULT_GLOBAL_RATES, normalizeGlobalRates),
      loadSettingValue(SUPPLIER_OVERRIDE_KEY, {}, normalizeSupplierOverrides),
      Supplier.findAll({
        attributes: ["supplier_id", "name", "email", "account_status"],
        raw: true,
        where: { account_status: { [Op.ne]: "blocked" } },
        order: [["created_at", "DESC"]],
      }),
    ]);

    const supplierIds = suppliers.map((supplier) => supplier.supplier_id);
    const skuRows =
      supplierIds.length > 0
        ? await sequelize.query(
            `
              SELECT
                p.supplier_id,
                COUNT(DISTINCT p.product_id)::int AS product_count,
                COUNT(pv.variant_id)::int AS sku_count
              FROM products p
              LEFT JOIN product_variants pv
                ON pv.product_id = p.product_id
               AND pv.is_active = TRUE
              WHERE p.supplier_id IN (:supplierIds)
                AND p.approval_status = 'approved'
                AND p.lifecycle_status = 'active'
              GROUP BY p.supplier_id
            `,
            {
              replacements: { supplierIds },
              type: QueryTypes.SELECT,
            },
          )
        : [];

    const mtdGmvRows =
      supplierIds.length > 0
        ? await sequelize.query(
            `
              SELECT
                so.supplier_id,
                COALESCE(SUM(COALESCE(so.total_price, 0)), 0)::float AS mtd_gmv
              FROM shopify_orders so
              WHERE so.supplier_id IN (:supplierIds)
                AND so.created_at >= DATE_TRUNC('month', NOW())
                AND so.status NOT IN ('Cancelled', 'Refunded')
              GROUP BY so.supplier_id
            `,
            {
              replacements: { supplierIds },
              type: QueryTypes.SELECT,
            },
          )
        : [];

    const categoryRows =
      supplierIds.length > 0
        ? await sequelize.query(
            `
              SELECT
                p.supplier_id,
                c.name AS category_name,
                COUNT(pv.variant_id)::int AS sku_count
              FROM products p
              LEFT JOIN product_variants pv
                ON pv.product_id = p.product_id
               AND pv.is_active = TRUE
              LEFT JOIN categories c
                ON c.id = p.category_id
              WHERE p.supplier_id IN (:supplierIds)
                AND p.approval_status = 'approved'
                AND p.lifecycle_status = 'active'
              GROUP BY p.supplier_id, c.name
            `,
            {
              replacements: { supplierIds },
              type: QueryTypes.SELECT,
            },
          )
        : [];

    const skuMap = new Map();
    for (const row of skuRows) {
      skuMap.set(String(row.supplier_id), {
        product_count: Number(row.product_count) || 0,
        sku_count: Number(row.sku_count) || 0,
      });
    }

    const gmvMap = new Map();
    for (const row of mtdGmvRows) {
      gmvMap.set(String(row.supplier_id), toMoney(row.mtd_gmv, 0));
    }

    const primaryCategoryMap = new Map();
    for (const row of categoryRows) {
      const supplierId = String(row.supplier_id);
      const current = primaryCategoryMap.get(supplierId);
      const skuCount = Number(row.sku_count) || 0;
      if (!current || skuCount > current.sku_count) {
        primaryCategoryMap.set(supplierId, {
          category_name: normalizeText(row.category_name) || "General",
          sku_count: skuCount,
        });
      }
    }

    const merged = suppliers
      .map((supplier) => {
        const supplierId = String(supplier.supplier_id);
        const override = overridesMap[supplierId] || null;
        const skuInfo = skuMap.get(supplierId) || { product_count: 0, sku_count: 0 };
        const mtdGmv = gmvMap.get(supplierId) || 0;
        const primaryCategory = primaryCategoryMap.get(supplierId)?.category_name || "General";
        const commissionPct = override?.commission_pct ?? globalRates.base_commission_pct;
        const deltaPp = toMoney(commissionPct - globalRates.base_commission_pct, 0);
        const monthlyImpact = toMoney((mtdGmv * deltaPp) / 100, 0);
        const status = resolveOverrideStatus(override);
        return {
          supplier_id: supplierId,
          supplier_name: normalizeText(supplier.name) || "Unnamed supplier",
          supplier_email: normalizeText(supplier.email) || null,
          supplier_code: `SUP-${supplierId.replace(/-/g, "").slice(0, 4).toUpperCase()}`,
          primary_category: primaryCategory,
          product_count: skuInfo.product_count,
          sku_count: skuInfo.sku_count,
          monthly_gmv: mtdGmv,
          default_commission_pct: globalRates.base_commission_pct,
          commission_pct: toMoney(commissionPct, globalRates.base_commission_pct),
          delta_pp: deltaPp,
          monthly_impact: monthlyImpact,
          is_override: Boolean(override),
          status,
          window_start: override?.start_date || null,
          window_end: override?.end_date || null,
          is_discounted: Boolean(override) && deltaPp < 0,
          note: normalizeText(override?.note) || null,
          updated_at: override?.updated_at || null,
        };
      });

    const filtered = search
      ? merged.filter((row) => {
          const haystack = [
            row.supplier_name,
            row.supplier_email,
            row.supplier_id,
            row.note,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return haystack.includes(search);
        })
      : merged;

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const safePage = clamp(page, 1, totalPages);
    const rows = filtered.slice((safePage - 1) * limit, safePage * limit);

    const overrideRows = filtered.filter((row) => row.is_override);
    const activeOverrides = overrideRows.filter((row) => row.status === "active").length;
    const scheduledOverrides = overrideRows.filter((row) => row.status === "scheduled").length;
    const expiredOverrides = overrideRows.filter((row) => row.status === "expired").length;
    const discountedOverrides = overrideRows.filter((row) => row.delta_pp < 0).length;
    const premiumOverrides = overrideRows.filter((row) => row.delta_pp > 0).length;
    const totalOverrideCount = overrideRows.length;
    const netMonthlyImpact = toMoney(
      overrideRows.reduce((sum, row) => sum + toMoney(row.monthly_impact, 0), 0),
      0,
    );

    return res.status(200).json({
      success: true,
      data: {
        generated_at: new Date().toISOString(),
        summary: {
          total_overrides: totalOverrideCount,
          active_overrides: activeOverrides,
          scheduled_overrides: scheduledOverrides,
          expired_overrides: expiredOverrides,
          discounted_overrides: discountedOverrides,
          premium_overrides: premiumOverrides,
          net_monthly_impact: netMonthlyImpact,
          override_range: overrideRows.length
            ? {
                min_pct: toMoney(Math.min(...overrideRows.map((row) => row.commission_pct)), 0),
                max_pct: toMoney(Math.max(...overrideRows.map((row) => row.commission_pct)), 0),
              }
            : {
                min_pct: toMoney(globalRates.base_commission_pct, 0),
                max_pct: toMoney(globalRates.base_commission_pct, 0),
              },
          suppliers_covered: filtered.length,
          default_commission_pct: toMoney(globalRates.base_commission_pct, 0),
        },
        rows,
        pagination: {
          page: safePage,
          limit,
          totalItems,
          totalPages,
        },
      },
    });
  } catch (error) {
    console.error("getSupplierOverrideOverview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch supplier overrides",
    });
  }
}

export async function updateSupplierOverride(req, res) {
  try {
    const supplierId = normalizeText(req.params.supplier_id);
    if (!supplierId) {
      return res.status(400).json({
        success: false,
        message: "supplier_id is required",
      });
    }

    const supplier = await Supplier.findOne({
      where: { supplier_id: supplierId },
      attributes: ["supplier_id", "name", "email"],
      raw: true,
    });
    if (!supplier) {
      return res.status(404).json({
        success: false,
        message: "Supplier not found",
      });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const hasCommission = body.commission_pct !== undefined;
    const hasActive = body.active !== undefined;
    const hasNote = body.note !== undefined;
    const hasStartDate = body.start_date !== undefined;
    const hasEndDate = body.end_date !== undefined;
    if (!hasCommission && !hasActive && !hasNote && !hasStartDate && !hasEndDate && body.remove !== true) {
      return res.status(400).json({
        success: false,
        message: "commission_pct, active, note, start_date, end_date or remove flag is required",
      });
    }

    const [currentMap, globalRates] = await Promise.all([
      loadSettingValue(SUPPLIER_OVERRIDE_KEY, {}, normalizeSupplierOverrides),
      loadSettingValue(GLOBAL_RATES_KEY, DEFAULT_GLOBAL_RATES, normalizeGlobalRates),
    ]);
    const current = currentMap[supplierId] || null;

    const shouldRemove = body.remove === true;
    const nextMap = { ...currentMap };
    if (shouldRemove) {
      delete nextMap[supplierId];
    } else {
      if (
        hasCommission &&
        typeof body.commission_pct === "string" &&
        body.commission_pct.trim() === ""
      ) {
        return res.status(400).json({
          success: false,
          message: "commission_pct must be a valid number between 0 and 100",
        });
      }

      const nextCommissionRaw = hasCommission ? Number(body.commission_pct) : null;
      if (hasCommission && !Number.isFinite(nextCommissionRaw)) {
        return res.status(400).json({
          success: false,
          message: "commission_pct must be a valid number between 0 and 100",
        });
      }
      if (
        hasCommission &&
        (nextCommissionRaw < 0 || nextCommissionRaw > 100)
      ) {
        return res.status(400).json({
          success: false,
          message: "commission_pct must be a valid number between 0 and 100",
        });
      }

      const defaultBaseCommission = clamp(
        toMoney(globalRates.base_commission_pct, DEFAULT_GLOBAL_RATES.base_commission_pct),
        0,
        100,
      );

      const commissionPct = hasCommission
        ? clamp(toMoney(nextCommissionRaw, defaultBaseCommission), 0, 100)
        : current?.commission_pct ?? defaultBaseCommission;
      const activeParsed = hasActive ? normalizeBoolean(body.active) : current?.active;
      if (hasActive && activeParsed === null) {
        return res.status(400).json({
          success: false,
          message: "active must be true or false",
        });
      }

      const startDate = hasStartDate ? normalizeDateOnly(body.start_date) : normalizeDateOnly(current?.start_date);
      const endDate = hasEndDate ? normalizeDateOnly(body.end_date) : normalizeDateOnly(current?.end_date);
      if (hasStartDate && body.start_date && !startDate) {
        return res.status(400).json({
          success: false,
          message: "start_date must be a valid date",
        });
      }
      if (hasEndDate && body.end_date && !endDate) {
        return res.status(400).json({
          success: false,
          message: "end_date must be a valid date",
        });
      }
      if (startDate && endDate && endDate < startDate) {
        return res.status(400).json({
          success: false,
          message: "end_date must be on or after start_date",
        });
      }

      nextMap[supplierId] = {
        commission_pct: commissionPct,
        note: hasNote ? normalizeText(body.note) : current?.note || "",
        active: activeParsed === null || activeParsed === undefined ? true : activeParsed,
        start_date: startDate,
        end_date: endDate,
        updated_at: new Date().toISOString(),
        updated_by: req.user?.userId || null,
      };
    }

    await saveSettingValue(
      SUPPLIER_OVERRIDE_KEY,
      nextMap,
      "Supplier-specific commission overrides",
    );

    const actor = await getActorLabel(req.user?.userId || null, req.user?.email);
    const previousRate = current?.commission_pct ?? null;
    const nextRate = nextMap[supplierId]?.commission_pct ?? null;

    await appendAuditLog({
      type: "OVE",
      scope: "overrides",
      label: normalizeText(supplier.name) || "Supplier override",
      before: previousRate,
      after: nextRate,
      note: shouldRemove
        ? "Override removed"
        : normalizeText(body.note) || "Supplier override updated",
      changed_at: new Date().toISOString(),
      changed_by: actor,
    });

    return res.status(200).json({
      success: true,
      message: shouldRemove ? "Override removed successfully" : "Override updated successfully",
      data: {
        supplier_id: supplierId,
        supplier_name: supplier.name,
        override: nextMap[supplierId] || null,
      },
    });
  } catch (error) {
    console.error("updateSupplierOverride error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update supplier override",
    });
  }
}
