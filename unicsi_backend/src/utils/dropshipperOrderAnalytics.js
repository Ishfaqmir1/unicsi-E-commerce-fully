import { QueryTypes } from "sequelize";
import sequelize from "../config/database.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 366;
const analyticsCacheTtlCandidate = Number.parseInt(
  String(process.env.DROPSHIPPER_ANALYTICS_CACHE_TTL_MS || ""),
  10,
);
const DROPSHIPPER_ANALYTICS_CACHE_TTL_MS =
  Number.isFinite(analyticsCacheTtlCandidate) && analyticsCacheTtlCandidate > 0
    ? Math.max(5_000, analyticsCacheTtlCandidate)
    : 30_000;
const dropshipperAnalyticsCache = new Map();

function getCachedAnalytics(cacheKey) {
  const hit = dropshipperAnalyticsCache.get(cacheKey);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    dropshipperAnalyticsCache.delete(cacheKey);
    return null;
  }
  return hit.value;
}

function setCachedAnalytics(cacheKey, value) {
  dropshipperAnalyticsCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + DROPSHIPPER_ANALYTICS_CACHE_TTL_MS,
  });

  // Keep bounded memory usage.
  if (dropshipperAnalyticsCache.size > 300) {
    const oldestKey = dropshipperAnalyticsCache.keys().next().value;
    if (oldestKey) {
      dropshipperAnalyticsCache.delete(oldestKey);
    }
  }
}

function utcDayKeysInclusive(fromStr, toStr) {
  const keys = [];
  const start = new Date(`${fromStr}T00:00:00.000Z`);
  const end = new Date(`${toStr}T00:00:00.000Z`);
  for (let t = start.getTime(); t <= end.getTime(); t += 86400000) {
    keys.push(new Date(t).toISOString().slice(0, 10));
  }
  return keys;
}

function daysBetweenUtc(fromStr, toStr) {
  const start = new Date(`${fromStr}T00:00:00.000Z`);
  const end = new Date(`${toStr}T00:00:00.000Z`);
  return Math.floor((end - start) / 86400000) + 1;
}

/**
 * @param {Record<string, string | undefined>} query
 * @param {{ allowExceedMaxDays?: boolean }} [options]
 * @returns {{ fromStr: string, toStr: string, startDate: Date, endDate: Date, dayKeys: string[] }}
 */
export function parseAnalyticsDateRange(query, options = {}) {
  const allowExceedMaxDays = options?.allowExceedMaxDays === true;
  const todayUtc = new Date().toISOString().slice(0, 10);
  let fromStr = typeof query.from === "string" ? query.from.trim() : "";
  let toStr = typeof query.to === "string" ? query.to.trim() : "";

  if (!toStr) toStr = todayUtc;
  if (!fromStr) {
    const end = new Date(`${toStr}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() - 29);
    fromStr = end.toISOString().slice(0, 10);
  }

  if (!DATE_RE.test(fromStr) || !DATE_RE.test(toStr)) {
    throw new Error("Invalid date: use from and to as YYYY-MM-DD");
  }

  if (fromStr > toStr) {
    throw new Error("from must be on or before to");
  }

  if (!allowExceedMaxDays && daysBetweenUtc(fromStr, toStr) > MAX_RANGE_DAYS) {
    throw new Error(`Date range cannot exceed ${MAX_RANGE_DAYS} days`);
  }

  const startDate = new Date(`${fromStr}T00:00:00.000Z`);
  const endDate = new Date(`${toStr}T23:59:59.999Z`);
  const dayKeys = utcDayKeysInclusive(fromStr, toStr);

  return { fromStr, toStr, startDate, endDate, dayKeys };
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Same length in calendar days as current period, immediately before `fromStr` (UTC).
 * @param {string} fromStr YYYY-MM-DD
 * @param {number} dayCount inclusive days (e.g. dayKeys.length)
 */
export function getPreviousPeriodBounds(fromStr, dayCount) {
  const n = Math.max(Number(dayCount) || 0, 1);
  const prevTo = new Date(`${fromStr}T00:00:00.000Z`);
  prevTo.setUTCDate(prevTo.getUTCDate() - 1);
  const prevFrom = new Date(prevTo);
  prevFrom.setUTCDate(prevFrom.getUTCDate() - (n - 1));
  const prevFromStr = prevFrom.toISOString().slice(0, 10);
  const prevToStr = prevTo.toISOString().slice(0, 10);
  return {
    fromStr: prevFromStr,
    toStr: prevToStr,
    startDate: new Date(`${prevFromStr}T00:00:00.000Z`),
    endDate: new Date(`${prevToStr}T23:59:59.999Z`),
  };
}

const STATUS_EXPR =
  "COALESCE(NULLIF(bo.\"dropshipper_order_status\"::text, ''), NULLIF(bo.\"status\"::text, ''), 'Pending')";

const ORDER_TS_EXPR = `
  COALESCE(
    CASE
      WHEN COALESCE(so."shopify_raw_payload"->>'created_at', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        THEN (so."shopify_raw_payload"->>'created_at')::timestamptz
      ELSE NULL
    END,
    so."created_at"
  )
`;

function normalizePaymentMethodFilter(rawValue) {
  const normalized = String(rawValue || "").trim().toLowerCase();
  if (normalized === "cod" || normalized === "prepaid") {
    return normalized;
  }
  return null;
}

function normalizeProductFilter(rawValue) {
  const normalized = String(rawValue || "").trim();
  if (!normalized || normalized.toLowerCase() === "all") {
    return null;
  }
  return normalized;
}

export function resolveDropshipperAnalyticsFilters(query = {}) {
  return {
    paymentMethod: normalizePaymentMethodFilter(
      query.payment_method ?? query.paymentMethod,
    ),
    productRef: normalizeProductFilter(
      query.product_id ??
        query.productId ??
        query.product_name ??
        query.productName,
    ),
  };
}

function buildAnalyticsSqlContext(filters = {}) {
  const paymentMethod = normalizePaymentMethodFilter(filters.paymentMethod);
  const productRef = normalizeProductFilter(filters.productRef);
  const replacements = {};
  const extraWhereClauses = [];
  const filterKeyParts = [];

  if (paymentMethod) {
    if (paymentMethod === "cod") {
      extraWhereClauses.push(`
        AND UPPER(COALESCE(so."payment_method"::text, '')) ~ '(COD|CASH)'
      `);
    } else {
      extraWhereClauses.push(`
        AND COALESCE(NULLIF(TRIM(so."payment_method"::text), ''), '') <> ''
        AND UPPER(COALESCE(so."payment_method"::text, '')) !~ '(COD|CASH)'
      `);
    }
    filterKeyParts.push(`pm:${paymentMethod}`);
  } else {
    filterKeyParts.push("pm:all");
  }

  if (productRef) {
    replacements.productRef = productRef;
    replacements.productRefLike = `%${productRef.toLowerCase()}%`;
    extraWhereClauses.push(`
      AND (
        EXISTS (
          SELECT 1
          FROM "shopify_order_items" soi
          WHERE soi."order_id" = so."order_id"
            AND (
              COALESCE(
                NULLIF(soi."product_id"::text, ''),
                NULLIF(soi."shopify_variant_id", ''),
                NULLIF(soi."sku", ''),
                'unknown'
              ) = :productRef
              OR LOWER(COALESCE(soi."title", '')) LIKE :productRefLike
            )
        )
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements(COALESCE(so."items_json", '[]'::jsonb)) AS item(value)
          WHERE (
            COALESCE(
              NULLIF(item.value->>'productId', ''),
              NULLIF(item.value->>'shopifyVariantId', ''),
              NULLIF(item.value->>'sku', ''),
              'unknown'
            ) = :productRef
            OR LOWER(COALESCE(item.value->>'title', '')) LIKE :productRefLike
          )
        )
      )
    `);
    filterKeyParts.push(`pr:${productRef.toLowerCase()}`);
  } else {
    filterKeyParts.push("pr:all");
  }

  const baseOrdersCte = `
    base_orders AS (
      SELECT
        so.*,
        ${ORDER_TS_EXPR} AS "order_ts"
      FROM "shopify_orders" so
      WHERE so."dropshipper_id" = :dropshipperId
        AND ${ORDER_TS_EXPR} BETWEEN :startDate AND :endDate
        ${extraWhereClauses.join("\n")}
    )
  `;

  const normalizedItemsCte = `
    ${baseOrdersCte},
    normalized_items AS (
      SELECT
        bo."order_id" AS "orderId",
        bo."supplier_id"::text AS "supplierId",
        COALESCE(
          NULLIF(soi."product_id"::text, ''),
          NULLIF(soi."shopify_variant_id", ''),
          NULLIF(soi."sku", ''),
          'unknown'
        ) AS "productId",
        COALESCE(
          NULLIF(TRIM(soi."title"), ''),
          NULLIF(TRIM(soi."variant_title"), ''),
          NULLIF(TRIM(soi."sku"), ''),
          'Untitled product'
        ) AS "title",
        COALESCE(soi."quantity", 0)::numeric AS "quantity",
        COALESCE(soi."price", 0)::numeric AS "price"
      FROM base_orders bo
      INNER JOIN "shopify_order_items" soi ON soi."order_id" = bo."order_id"

      UNION ALL

      SELECT
        bo."order_id" AS "orderId",
        COALESCE(
          NULLIF(item.value->>'supplierId', ''),
          bo."supplier_id"::text
        ) AS "supplierId",
        COALESCE(
          NULLIF(item.value->>'productId', ''),
          NULLIF(item.value->>'shopifyVariantId', ''),
          NULLIF(item.value->>'sku', ''),
          'unknown'
        ) AS "productId",
        COALESCE(
          NULLIF(item.value->>'title', ''),
          NULLIF(item.value->>'variantTitle', ''),
          NULLIF(item.value->>'sku', ''),
          'Untitled product'
        ) AS "title",
        CASE
          WHEN COALESCE(item.value->>'quantity', '') ~ '^-?[0-9]+([.][0-9]+)?$'
            THEN (item.value->>'quantity')::numeric
          ELSE 0
        END AS "quantity",
        CASE
          WHEN COALESCE(item.value->>'price', '') ~ '^-?[0-9]+([.][0-9]+)?$'
            THEN (item.value->>'price')::numeric
          ELSE 0
        END AS "price"
      FROM base_orders bo
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bo."items_json", '[]'::jsonb)) AS item(value)
      WHERE NOT EXISTS (
        SELECT 1
        FROM "shopify_order_items" soi
        WHERE soi."order_id" = bo."order_id"
      )
    )
  `;

  return {
    baseOrdersCte,
    normalizedItemsCte,
    replacements,
    cacheFilterKey: filterKeyParts.join("|"),
  };
}

/**
 * Summary + status breakdown only (for prior-period comparison; avoids full analytics cost).
 * @param {{ dropshipperId: string, startDate: Date, endDate: Date, filters?: { paymentMethod?: string | null, productRef?: string | null } }} params
 */
export async function getDropshipperBulkOrderSummaryWithStatus(params) {
  const { dropshipperId, startDate, endDate, filters = {} } = params;
  const sqlContext = buildAnalyticsSqlContext(filters);
  const cacheKey = `summary:${dropshipperId}:${new Date(startDate).toISOString()}:${new Date(endDate).toISOString()}:${sqlContext.cacheFilterKey}`;
  const cached = getCachedAnalytics(cacheKey);
  if (cached) {
    return cached;
  }

  const replacements = {
    dropshipperId,
    startDate,
    endDate,
    ...sqlContext.replacements,
  };

  const [summaryRow = {}] = await sequelize.query(
    `
      WITH ${sqlContext.baseOrdersCte}
      SELECT
        COUNT(*)::int AS "orderCount",
        COALESCE(SUM(COALESCE(bo."total_price", 0)), 0)::float AS "gmv",
        COALESCE(SUM(COALESCE(bo."platform_margin", 0)), 0)::float AS "platformMargin"
      FROM base_orders bo
    `,
    {
      replacements,
      type: QueryTypes.SELECT,
    },
  );

  const [unitsRow = {}] = await sequelize.query(
    `
      WITH ${sqlContext.normalizedItemsCte}
      SELECT
        COALESCE(SUM(COALESCE(ni."quantity", 0)), 0)::int AS "units"
      FROM normalized_items ni
    `,
    {
      replacements,
      type: QueryTypes.SELECT,
    },
  );

  const statusRows = await sequelize.query(
    `
      WITH ${sqlContext.baseOrdersCte}
      SELECT
        ${STATUS_EXPR} AS "orderStatus",
        COUNT(*)::int AS "count",
        COALESCE(SUM(COALESCE(bo."total_price", 0)), 0)::float AS "gmv"
      FROM base_orders bo
      GROUP BY 1
      ORDER BY 2 DESC
    `,
    {
      replacements,
      type: QueryTypes.SELECT,
    },
  );

  const byStatus = statusRows
    .map((row) => ({
      orderStatus: row.orderStatus,
      count: num(row.count),
      gmv: num(row.gmv),
    }))
    .sort((a, b) => b.count - a.count);

  const gmvT = num(summaryRow?.gmv);
  const pmT = num(summaryRow?.platformMargin);
  const marginPctOfGmv = gmvT > 0 ? Math.round((pmT / gmvT) * 1000) / 10 : 0;

  const response = {
    summary: {
      orderCount: num(summaryRow?.orderCount),
      units: num(unitsRow?.units),
      gmv: gmvT,
      platformMargin: pmT,
      marginPctOfGmv,
    },
    byStatus,
  };

  setCachedAnalytics(cacheKey, response);
  return response;
}

async function fetchTopProducts({
  dropshipperId,
  startDate,
  endDate,
  filters = {},
}) {
  const sqlContext = buildAnalyticsSqlContext(filters);
  const rows = await sequelize.query(
    `
      WITH ${sqlContext.normalizedItemsCte}
      SELECT
        ni."productId" AS "productId",
        MAX(ni."title") AS "title",
        COUNT(DISTINCT ni."orderId")::int AS "orderCount",
        COALESCE(SUM(COALESCE(ni."quantity", 0)), 0)::int AS "units",
        COALESCE(
          SUM(COALESCE(ni."price", 0) * COALESCE(ni."quantity", 0)),
          0
        )::float AS "gmv"
      FROM normalized_items ni
      GROUP BY 1
      ORDER BY "gmv" DESC
    `,
    {
      replacements: {
        dropshipperId,
        startDate,
        endDate,
        ...sqlContext.replacements,
      },
      type: QueryTypes.SELECT,
    },
  );

  return rows.map((row) => ({
    productId: row.productId,
    title: row.title || "Untitled product",
    orderCount: num(row.orderCount),
    units: num(row.units),
    gmv: num(row.gmv),
  }));
}

async function fetchBySupplier({
  dropshipperId,
  startDate,
  endDate,
  filters = {},
}) {
  const sqlContext = buildAnalyticsSqlContext(filters);
  const replacements = {
    dropshipperId,
    startDate,
    endDate,
    ...sqlContext.replacements,
  };

  const supplierRows = await sequelize.query(
    `
      WITH ${sqlContext.baseOrdersCte}
      SELECT
        bo."supplier_id"::text AS "supplierId",
        COALESCE(MAX(NULLIF(TRIM(s."name"), '')), 'Unknown supplier') AS "supplierName",
        COUNT(*)::int AS "orderCount",
        COALESCE(SUM(COALESCE(bo."total_price", 0)), 0)::float AS "gmv"
      FROM base_orders bo
      LEFT JOIN "suppliers" s ON s."supplier_id" = bo."supplier_id"
      WHERE bo."supplier_id" IS NOT NULL
      GROUP BY bo."supplier_id"
      ORDER BY "gmv" DESC
      LIMIT 20
    `,
    {
      replacements,
      type: QueryTypes.SELECT,
    },
  );

  const supplierUnitsRows = await sequelize.query(
    `
      WITH ${sqlContext.normalizedItemsCte}
      SELECT
        COALESCE(NULLIF(ni."supplierId", ''), bo."supplier_id"::text) AS "supplierId",
        COALESCE(SUM(COALESCE(ni."quantity", 0)), 0)::int AS "units"
      FROM base_orders bo
      LEFT JOIN normalized_items ni ON ni."orderId" = bo."order_id"
      WHERE bo."supplier_id" IS NOT NULL
      GROUP BY 1
    `,
    {
      replacements,
      type: QueryTypes.SELECT,
    },
  );

  const unitsBySupplier = new Map(
    supplierUnitsRows.map((row) => [String(row.supplierId || ""), num(row.units)]),
  );

  return supplierRows.map((row) => {
    const supplierId = String(row.supplierId || "");
    return {
      supplierId,
      supplierName: row.supplierName || "Unknown supplier",
      orderCount: num(row.orderCount),
      units: unitsBySupplier.get(supplierId) ?? 0,
      gmv: num(row.gmv),
    };
  });
}

/**
 * @param {{ dropshipperId: string, startDate: Date, endDate: Date, dayKeys: string[], filters?: { paymentMethod?: string | null, productRef?: string | null } }} params
 */
export async function getDropshipperBulkOrderAnalytics(params) {
  const { dropshipperId, startDate, endDate, dayKeys, filters = {} } = params;
  const sqlContext = buildAnalyticsSqlContext(filters);
  const cacheKey = `full:${dropshipperId}:${new Date(startDate).toISOString()}:${new Date(endDate).toISOString()}:${dayKeys?.length || 0}:${sqlContext.cacheFilterKey}`;
  const cached = getCachedAnalytics(cacheKey);
  if (cached) {
    return cached;
  }

  const replacements = {
    dropshipperId,
    startDate,
    endDate,
    ...sqlContext.replacements,
  };

  const [summaryRow = {}] = await sequelize.query(
    `
      WITH ${sqlContext.baseOrdersCte}
      SELECT
        COUNT(*)::int AS "orderCount",
        COALESCE(SUM(COALESCE(bo."total_price", 0)), 0)::float AS "gmv",
        COALESCE(SUM(COALESCE(bo."platform_margin", 0)), 0)::float AS "platformMargin"
      FROM base_orders bo
    `,
    {
      replacements,
      type: QueryTypes.SELECT,
    },
  );

  const [unitsRow = {}] = await sequelize.query(
    `
      WITH ${sqlContext.normalizedItemsCte}
      SELECT
        COALESCE(SUM(COALESCE(ni."quantity", 0)), 0)::int AS "units"
      FROM normalized_items ni
    `,
    {
      replacements,
      type: QueryTypes.SELECT,
    },
  );

  const [statusRows, seriesRows, seriesUnitsRows, paymentMethodRows, paymentStatusRows, productRows, bySupplier] =
    await Promise.all([
      sequelize.query(
        `
          WITH ${sqlContext.baseOrdersCte}
          SELECT
            ${STATUS_EXPR} AS "orderStatus",
            COUNT(*)::int AS "count",
            COALESCE(SUM(COALESCE(bo."total_price", 0)), 0)::float AS "gmv"
          FROM base_orders bo
          GROUP BY 1
          ORDER BY 2 DESC
        `,
        {
          replacements,
          type: QueryTypes.SELECT,
        },
      ),
      sequelize.query(
        `
          WITH ${sqlContext.baseOrdersCte}
          SELECT
            to_char(date_trunc('day', bo."order_ts"), 'YYYY-MM-DD') AS "date",
            COUNT(*)::int AS "orderCount",
            COALESCE(SUM(COALESCE(bo."total_price", 0)), 0)::float AS "gmv",
            COALESCE(SUM(COALESCE(bo."platform_margin", 0)), 0)::float AS "platformMargin"
          FROM base_orders bo
          GROUP BY 1
        `,
        {
          replacements,
          type: QueryTypes.SELECT,
        },
      ),
      sequelize.query(
        `
          WITH ${sqlContext.normalizedItemsCte}
          SELECT
            to_char(date_trunc('day', bo."order_ts"), 'YYYY-MM-DD') AS "date",
            COALESCE(SUM(COALESCE(ni."quantity", 0)), 0)::int AS "units"
          FROM base_orders bo
          LEFT JOIN normalized_items ni ON ni."orderId" = bo."order_id"
          GROUP BY 1
        `,
        {
          replacements,
          type: QueryTypes.SELECT,
        },
      ),
      sequelize.query(
        `
          WITH ${sqlContext.baseOrdersCte}
          SELECT
            COALESCE(NULLIF(bo."payment_method"::text, ''), 'Unknown') AS "paymentMethod",
            COUNT(*)::int AS "count",
            COALESCE(SUM(COALESCE(bo."total_price", 0)), 0)::float AS "gmv"
          FROM base_orders bo
          GROUP BY 1
          ORDER BY 2 DESC
        `,
        {
          replacements,
          type: QueryTypes.SELECT,
        },
      ),
      sequelize.query(
        `
          WITH ${sqlContext.baseOrdersCte}
          SELECT
            COALESCE(NULLIF(bo."payment_status"::text, ''), 'Unknown') AS "paymentStatus",
            COUNT(*)::int AS "count",
            COALESCE(SUM(COALESCE(bo."total_price", 0)), 0)::float AS "gmv"
          FROM base_orders bo
          GROUP BY 1
          ORDER BY 2 DESC
        `,
        {
          replacements,
          type: QueryTypes.SELECT,
        },
      ),
      fetchTopProducts({ dropshipperId, startDate, endDate, filters }),
      fetchBySupplier({ dropshipperId, startDate, endDate, filters }),
    ]);

  const topProducts = productRows.slice(0, 10);

  const byDay = new Map();
  for (const row of seriesRows) {
    const key = String(row.date || "").slice(0, 10);
    const gmvDay = num(row.gmv);
    const pmDay = num(row.platformMargin);
    byDay.set(key, {
      orders: num(row.orderCount),
      gmv: gmvDay,
      platformMargin: pmDay,
      marginPct: gmvDay > 0 ? Math.round((pmDay / gmvDay) * 1000) / 10 : 0,
    });
  }

  const unitsByDay = new Map(
    seriesUnitsRows.map((row) => [String(row.date || "").slice(0, 10), num(row.units)]),
  );

  const timeseries = dayKeys.map((date) => {
    const hit = byDay.get(date);
    return {
      date,
      orders: hit?.orders ?? 0,
      units: unitsByDay.get(date) ?? 0,
      gmv: hit?.gmv ?? 0,
      marginPct: hit?.marginPct ?? 0,
    };
  });

  const byStatus = statusRows
    .map((row) => ({
      orderStatus: row.orderStatus,
      count: num(row.count),
      gmv: num(row.gmv),
    }))
    .sort((a, b) => b.count - a.count);

  const byPaymentMethod = paymentMethodRows
    .map((row) => ({
      paymentMethod: row.paymentMethod || "Unknown",
      count: num(row.count),
      gmv: num(row.gmv),
    }))
    .sort((a, b) => b.count - a.count);

  const byPaymentStatus = paymentStatusRows
    .map((row) => ({
      paymentStatus: row.paymentStatus || "Unknown",
      count: num(row.count),
      gmv: num(row.gmv),
    }))
    .sort((a, b) => b.count - a.count);

  const gmvTotal = num(summaryRow?.gmv);
  const platformMarginTotal = num(summaryRow?.platformMargin);
  const marginPctOfGmv =
    gmvTotal > 0 ? Math.round((platformMarginTotal / gmvTotal) * 1000) / 10 : 0;

  const response = {
    summary: {
      orderCount: num(summaryRow?.orderCount),
      units: num(unitsRow?.units),
      gmv: gmvTotal,
      platformMargin: platformMarginTotal,
      marginPctOfGmv,
    },
    byStatus,
    byPaymentMethod,
    byPaymentStatus,
    timeseries,
    products: productRows,
    topProducts,
    bySupplier,
  };

  setCachedAnalytics(cacheKey, response);
  return response;
}

export function emptyOrderAnalytics(dayKeys) {
  return {
    summary: {
      orderCount: 0,
      units: 0,
      gmv: 0,
      platformMargin: 0,
      marginPctOfGmv: 0,
    },
    byStatus: [],
    byPaymentMethod: [],
    byPaymentStatus: [],
    timeseries: dayKeys.map((date) => ({
      date,
      orders: 0,
      units: 0,
      gmv: 0,
      marginPct: 0,
    })),
    products: [],
    topProducts: [],
    bySupplier: [],
  };
}
