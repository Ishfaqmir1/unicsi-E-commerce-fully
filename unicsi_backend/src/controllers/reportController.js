import sequelize from "../config/database.js";
import { QueryTypes, Op } from "sequelize";
import XLSX from "xlsx";

// ─── Helper: date range filter ───────────────────────────────
function buildDateRange(start_date, end_date) {
  const conditions = [];
  const replacements = {};

  if (start_date) {
    conditions.push(`created_at >= :start_date`);
    replacements.start_date = start_date;
  }
  if (end_date) {
    conditions.push(`created_at <= :end_date`);
    replacements.end_date = end_date + " 23:59:59";
  }

  return { conditions, replacements };
}

function buildWhereClause(conditions) {
  return conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
}

const ORDER_STATE_SQL = (alias = "o") => `COALESCE(
  NULLIF(TRIM(${alias}.shipping_address->>'province'), ''),
  NULLIF(TRIM(${alias}.shipping_address->>'state'), ''),
  NULLIF(TRIM(${alias}.shipping_address->>'province_code'), ''),
  'Unknown'
)`;

const toNumberSafe = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toIsoDate = (date) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

function resolvePreviousRange(startDateStr, endDateStr) {
  if (!startDateStr || !endDateStr) return null;
  const start = new Date(`${startDateStr}T00:00:00.000Z`);
  const end = new Date(`${endDateStr}T00:00:00.000Z`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return null;
  }

  const diffMs = end.getTime() - start.getTime();
  const dayCount = Math.floor(diffMs / 86_400_000) + 1;
  const prevEnd = new Date(start.getTime() - 86_400_000);
  const prevStart = new Date(prevEnd.getTime() - (dayCount - 1) * 86_400_000);

  return {
    start: toIsoDate(prevStart),
    end: toIsoDate(prevEnd),
  };
}

const csvEscape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

function toCsv(headers, rows) {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(","));
  }
  return lines.join("\n");
}

function toSectionedCsv(sections) {
  const lines = [];
  sections.forEach((section, index) => {
    if (index > 0) lines.push("");
    lines.push(csvEscape(section.title));
    if (section.headers?.length) {
      lines.push(section.headers.map(csvEscape).join(","));
    }
    for (const row of section.rows || []) {
      lines.push(row.map(csvEscape).join(","));
    }
  });
  return lines.join("\n");
}

function sendCsvFile(res, filename, csvContent) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}.csv"`);
  res.send(csvContent);
}

function sendXlsxFile(res, filename, sheets) {
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
    const source =
      rows.length > 0 ? rows : [{ note: "No data available for selected filters" }];
    const worksheet = XLSX.utils.json_to_sheet(source);
    XLSX.utils.book_append_sheet(workbook, worksheet, String(sheet.name || "Sheet1").slice(0, 31));
  }

  const fileBuffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", `attachment; filename="${filename}.xlsx"`);
  res.send(fileBuffer);
}

const isPlainObject = (value) =>
  Object.prototype.toString.call(value) === "[object Object]";

const sanitizeSheetName = (value, fallback = "Sheet") => {
  const normalized = String(value || fallback)
    .replace(/[\\/?*[\]:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const safe = normalized || fallback;
  return safe.slice(0, 31);
};

const uniqueSheetName = (value, usedNames, fallback = "Sheet") => {
  const base = sanitizeSheetName(value, fallback);
  let candidate = base;
  let counter = 1;
  while (usedNames.has(candidate)) {
    const suffix = ` ${counter}`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    counter += 1;
  }
  usedNames.add(candidate);
  return candidate;
};

const toDisplayRowValue = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "string") {
    return value;
  }
  return JSON.stringify(value);
};

const flattenValueForSheet = (value, out, keyPrefix, depth = 0) => {
  const safeKey = keyPrefix || "value";
  if (value === null || value === undefined) {
    out[safeKey] = null;
    return;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      out[safeKey] = "";
      return;
    }
    if (value.every((item) => ["string", "number", "boolean"].includes(typeof item))) {
      out[safeKey] = value.join(" | ");
      return;
    }
    out[safeKey] = JSON.stringify(value);
    return;
  }

  if (typeof value === "object") {
    if (depth >= 2 || !isPlainObject(value)) {
      out[safeKey] = toDisplayRowValue(value);
      return;
    }

    const entries = Object.entries(value);
    if (entries.length === 0) {
      out[safeKey] = "";
      return;
    }

    entries.forEach(([key, nested]) => {
      flattenValueForSheet(nested, out, keyPrefix ? `${keyPrefix}.${key}` : key, depth + 1);
    });
    return;
  }

  out[safeKey] = value;
};

const flattenObjectToSheetRow = (value) => {
  const row = {};
  if (isPlainObject(value)) {
    Object.entries(value).forEach(([key, nested]) => {
      flattenValueForSheet(nested, row, key);
    });
    return row;
  }
  flattenValueForSheet(value, row, "value");
  return row;
};

const extractSectionsForWorkbook = (payload, sectionTitle) => {
  if (Array.isArray(payload)) {
    return [
      {
        title: sectionTitle,
        rows: payload.map((item) => flattenObjectToSheetRow(item)),
      },
    ];
  }

  if (!isPlainObject(payload)) {
    return [{ title: sectionTitle, rows: [flattenObjectToSheetRow(payload)] }];
  }

  const sections = [];
  const summary = {};

  Object.entries(payload).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      sections.push({
        title: `${sectionTitle} / ${key}`,
        rows: value.map((item) => flattenObjectToSheetRow(item)),
      });
      return;
    }
    summary[key] = value;
  });

  if (Object.keys(summary).length > 0) {
    sections.unshift({
      title: `${sectionTitle} / summary`,
      rows: [flattenObjectToSheetRow(summary)],
    });
  }

  if (sections.length === 0) {
    sections.push({
      title: sectionTitle,
      rows: [flattenObjectToSheetRow(payload)],
    });
  }

  return sections;
};

// ═══════════════════════════════════════════════════════════════
//  1. DASHBOARD OVERVIEW
// ═══════════════════════════════════════════════════════════════
export const getDashboardOverview = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    const dateFilter = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    // Run all overview queries in parallel
    const [
      orderStats,
      revenueStats,
      supplierCount,
      dropshipperCount,
      productCount,
      returnStats,
      ndrStats,
    ] = await Promise.all([
      // Order counts by status
      sequelize.query(
        `SELECT
          COUNT(*) AS total_orders,
          COUNT(*) FILTER (WHERE status = 'Delivered') AS delivered,
          COUNT(*) FILTER (WHERE status = 'Pending') AS pending,
          COUNT(*) FILTER (WHERE status = 'Dispatched' OR status = 'In_Transit') AS in_transit,
          COUNT(*) FILTER (WHERE status = 'Cancelled') AS cancelled,
          COUNT(*) FILTER (WHERE status = 'Refunded') AS refunded
        FROM shopify_orders ${dateFilter}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Revenue & financials
      sequelize.query(
        `SELECT
          COALESCE(SUM(total_price), 0) AS total_revenue,
          COALESCE(SUM(cost_price), 0) AS total_cost,
          COALESCE(SUM(platform_margin), 0) AS total_platform_margin,
          COALESCE(SUM(supplier_payout), 0) AS total_supplier_payout,
          COALESCE(SUM(shipping_charges), 0) AS total_shipping_charges,
          COALESCE(AVG(total_price), 0) AS avg_order_value
        FROM shopify_orders ${dateFilter}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Supplier count
      sequelize.query(
        `SELECT COUNT(*) AS count FROM suppliers`,
        { type: QueryTypes.SELECT }
      ),

      // Dropshipper count
      sequelize.query(
        `SELECT COUNT(*) AS count FROM "Users" WHERE role = 'RESELLER'`,
        { type: QueryTypes.SELECT }
      ),

      // Product count
      sequelize.query(
        `SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE approval_status = 'approved') AS approved,
          COUNT(*) FILTER (WHERE approval_status = 'submitted') AS pending_review,
          COUNT(*) FILTER (WHERE lifecycle_status = 'active') AS active
        FROM products`,
        { type: QueryTypes.SELECT }
      ),

      // Return stats
      sequelize.query(
        `SELECT
          COUNT(*) AS total_returns,
          COALESCE(SUM(refund_amount), 0) AS total_refund_amount,
          COUNT(*) FILTER (WHERE status = 'requested') AS pending_returns
        FROM return_orders ${dateFilter}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // NDR stats
      sequelize.query(
        `SELECT
          COUNT(*) AS total_ndr,
          COUNT(*) FILTER (WHERE status = 'created' OR status = 'action_pending') AS open_ndr,
          COUNT(*) FILTER (WHERE status = 'rto') AS rto_count
        FROM ndr_cases ${dateFilter.replace(/created_at/g, '"createdAt"')}`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        orders: orderStats[0],
        revenue: revenueStats[0],
        suppliers: supplierCount[0],
        dropshippers: dropshipperCount[0],
        products: productCount[0],
        returns: returnStats[0],
        ndr: ndrStats[0],
      },
    });
  } catch (error) {
    console.error("getDashboardOverview error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch dashboard overview" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  2. SALES REPORT
// ═══════════════════════════════════════════════════════════════
export const getSalesReport = async (req, res) => {
  try {
    const {
      start_date,
      end_date,
      group_by = "day", // day, week, month
      supplier_id,
      dropshipper_id,
      status,
      payment_method,
    } = req.query;

    const { conditions, replacements } = buildDateRange(start_date, end_date);
    if (supplier_id) {
      conditions.push(`supplier_id = :supplier_id`);
      replacements.supplier_id = supplier_id;
    }
    if (dropshipper_id) {
      conditions.push(`dropshipper_id = :dropshipper_id`);
      replacements.dropshipper_id = dropshipper_id;
    }
    if (status) {
      conditions.push(`status = :status`);
      replacements.status = status;
    }
    if (payment_method) {
      conditions.push(`payment_method = :payment_method`);
      replacements.payment_method = payment_method;
    }

    const whereClause = buildWhereClause(conditions);

    const groupExpr =
      group_by === "month"
        ? `TO_CHAR(created_at, 'YYYY-MM')`
        : group_by === "week"
          ? `TO_CHAR(DATE_TRUNC('week', created_at), 'YYYY-MM-DD')`
          : `TO_CHAR(created_at, 'YYYY-MM-DD')`;

    const [timeSeries, summary] = await Promise.all([
      sequelize.query(
        `SELECT
          ${groupExpr} AS period,
          COUNT(*) AS total_orders,
          COUNT(*) FILTER (WHERE status = 'Delivered') AS delivered,
          COUNT(*) FILTER (WHERE status = 'Cancelled') AS cancelled,
          COALESCE(SUM(total_price), 0) AS revenue,
          COALESCE(SUM(cost_price), 0) AS cost,
          COALESCE(SUM(platform_margin), 0) AS platform_margin,
          COALESCE(SUM(supplier_payout), 0) AS supplier_payout,
          COALESCE(SUM(shipping_charges), 0) AS shipping_charges,
          COALESCE(AVG(total_price), 0) AS avg_order_value
        FROM shopify_orders
        ${whereClause}
        GROUP BY period
        ORDER BY period ASC`,
        { replacements, type: QueryTypes.SELECT }
      ),

      sequelize.query(
        `SELECT
          COUNT(*) AS total_orders,
          COUNT(*) FILTER (WHERE status = 'Delivered') AS delivered,
          COUNT(*) FILTER (WHERE status = 'Cancelled') AS cancelled,
          COALESCE(SUM(total_price), 0) AS total_revenue,
          COALESCE(SUM(cost_price), 0) AS total_cost,
          COALESCE(SUM(platform_margin), 0) AS total_platform_margin,
          COALESCE(SUM(supplier_payout), 0) AS total_supplier_payout,
          COALESCE(SUM(shipping_charges), 0) AS total_shipping_charges,
          COALESCE(AVG(total_price), 0) AS avg_order_value
        FROM shopify_orders
        ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    return res.status(200).json({
      success: true,
      data: { summary: summary[0], timeSeries },
    });
  } catch (error) {
    console.error("getSalesReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch sales report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  3. SUPPLIER PERFORMANCE REPORT
// ═══════════════════════════════════════════════════════════════
export const getSupplierPerformanceReport = async (req, res) => {
  try {
    const { start_date, end_date, supplier_id } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    if (supplier_id) {
      conditions.push(`o.supplier_id = :supplier_id`);
      replacements.supplier_id = supplier_id;
    }

    const dateFilter = conditions.length ? `AND ${conditions.join(" AND ").replace(/created_at/g, "o.created_at")}` : "";

    const data = await sequelize.query(
      `SELECT
        s.supplier_id,
        s.name AS supplier_name,
        COUNT(o.order_id) AS total_orders,
        COUNT(o.order_id) FILTER (WHERE o.status = 'Delivered') AS delivered,
        COUNT(o.order_id) FILTER (WHERE o.status = 'Cancelled') AS cancelled,
        COUNT(o.order_id) FILTER (WHERE o.status = 'Refunded') AS refunded,
        COALESCE(SUM(o.total_price), 0) AS total_revenue,
        COALESCE(SUM(o.cost_price), 0) AS total_cost,
        COALESCE(SUM(o.platform_margin), 0) AS platform_margin,
        COALESCE(SUM(o.supplier_payout), 0) AS supplier_payout,
        COALESCE(AVG(o.total_price), 0) AS avg_order_value,
        ROUND(
          COUNT(o.order_id) FILTER (WHERE o.status = 'Delivered') * 100.0 / NULLIF(COUNT(o.order_id), 0), 2
        ) AS delivery_rate,
        ROUND(
          COUNT(o.order_id) FILTER (WHERE o.status = 'Cancelled') * 100.0 / NULLIF(COUNT(o.order_id), 0), 2
        ) AS cancellation_rate
      FROM suppliers s
      LEFT JOIN shopify_orders o ON o.supplier_id = s.supplier_id ${dateFilter}
      GROUP BY s.supplier_id, s.name
      ORDER BY total_revenue DESC`,
      { replacements, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("getSupplierPerformanceReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch supplier report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  4. DROPSHIPPER PERFORMANCE REPORT
// ═══════════════════════════════════════════════════════════════
export const getDropshipperPerformanceReport = async (req, res) => {
  try {
    const { start_date, end_date, dropshipper_id } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    if (dropshipper_id) {
      conditions.push(`o.dropshipper_id = :dropshipper_id`);
      replacements.dropshipper_id = dropshipper_id;
    }

    const dateFilter = conditions.length ? `AND ${conditions.join(" AND ").replace(/created_at/g, "o.created_at")}` : "";

    const data = await sequelize.query(
      `SELECT
        u.user_id AS dropshipper_id,
        u.name AS dropshipper_name,
        u.email,
        COUNT(o.order_id) AS total_orders,
        COUNT(o.order_id) FILTER (WHERE o.status = 'Delivered') AS delivered,
        COUNT(o.order_id) FILTER (WHERE o.status = 'Cancelled') AS cancelled,
        COALESCE(SUM(o.total_price), 0) AS total_revenue,
        COALESCE(SUM(o.platform_margin), 0) AS platform_margin,
        COALESCE(AVG(o.total_price), 0) AS avg_order_value,
        ROUND(
          COUNT(o.order_id) FILTER (WHERE o.status = 'Delivered') * 100.0 / NULLIF(COUNT(o.order_id), 0), 2
        ) AS delivery_rate
      FROM "Users" u
      LEFT JOIN shopify_orders o ON o.dropshipper_id = u.user_id ${dateFilter}
      WHERE u.role = 'RESELLER'
      GROUP BY u.user_id, u.name, u.email
      ORDER BY total_revenue DESC`,
      { replacements, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("getDropshipperPerformanceReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch dropshipper report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  5. PRODUCT PERFORMANCE REPORT
// ═══════════════════════════════════════════════════════════════
export const getProductPerformanceReport = async (req, res) => {
  try {
    const { start_date, end_date, supplier_id, limit = 50 } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    if (supplier_id) {
      conditions.push(`i.supplier_id = :supplier_id`);
      replacements.supplier_id = supplier_id;
    }

    const dateFilter = conditions.length ? `AND ${conditions.join(" AND ").replace(/created_at/g, "o.created_at")}` : "";
    replacements.limit = Number(limit);

    const data = await sequelize.query(
      `SELECT
        i.product_id,
        i.title AS product_title,
        i.sku,
        COUNT(DISTINCT o.order_id) AS total_orders,
        SUM(i.quantity) AS total_qty_sold,
        COALESCE(SUM(i.price * i.quantity), 0) AS total_revenue,
        COALESCE(SUM(i.cost_price * i.quantity), 0) AS total_cost,
        COALESCE(SUM(i.price * i.quantity) - SUM(i.cost_price * i.quantity), 0) AS total_profit,
        COALESCE(AVG(i.price), 0) AS avg_selling_price
      FROM shopify_order_items i
      JOIN shopify_orders o ON o.order_id = i.order_id ${dateFilter}
      GROUP BY i.product_id, i.title, i.sku
      ORDER BY total_revenue DESC
      LIMIT :limit`,
      { replacements, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("getProductPerformanceReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch product report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  6. PAYMENT & SETTLEMENT REPORT
// ═══════════════════════════════════════════════════════════════
export const getPaymentReport = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    const whereClause = buildWhereClause(conditions);

    const [paymentSummary, methodBreakdown, codVsPrepaid, settlementSummary] = await Promise.all([
      // Overall payment summary
      sequelize.query(
        `SELECT
          COUNT(*) AS total_orders,
          COALESCE(SUM(total_price), 0) AS total_amount,
          COUNT(*) FILTER (WHERE payment_status = 'pending') AS pending_payments,
          COUNT(*) FILTER (WHERE payment_status = 'settled') AS settled_payments,
          COUNT(*) FILTER (WHERE payment_status = 'refunded') AS refunded_payments,
          COALESCE(SUM(CASE WHEN payment_status = 'pending' THEN total_price ELSE 0 END), 0) AS pending_amount,
          COALESCE(SUM(CASE WHEN payment_status = 'settled' THEN total_price ELSE 0 END), 0) AS settled_amount,
          COALESCE(SUM(CASE WHEN payment_status = 'refunded' THEN total_price ELSE 0 END), 0) AS refunded_amount
        FROM shopify_orders
        ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // By payment method
      sequelize.query(
        `SELECT
          payment_method,
          COUNT(*) AS order_count,
          COALESCE(SUM(total_price), 0) AS total_amount
        FROM shopify_orders
        ${whereClause}
        GROUP BY payment_method`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // COD vs Prepaid breakdown
      sequelize.query(
        `SELECT
          COALESCE(SUM(CASE WHEN payment_method = 'COD' THEN total_price ELSE 0 END), 0) AS cod_amount,
          COALESCE(SUM(CASE WHEN payment_method = 'Prepaid' THEN total_price ELSE 0 END), 0) AS prepaid_amount,
          COUNT(*) FILTER (WHERE payment_method = 'COD') AS cod_count,
          COUNT(*) FILTER (WHERE payment_method = 'Prepaid') AS prepaid_count
        FROM shopify_orders
        ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Settlements overview
      sequelize.query(
        `SELECT
          settlement_status,
          COUNT(*) AS count,
          COALESCE(SUM(amount), 0) AS total_amount
        FROM settlements
        ${whereClause}
        GROUP BY settlement_status`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        summary: paymentSummary[0],
        by_method: methodBreakdown,
        cod_vs_prepaid: codVsPrepaid[0],
        settlements: settlementSummary,
      },
    });
  } catch (error) {
    console.error("getPaymentReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch payment report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  7. SHIPPING & LOGISTICS REPORT
// ═══════════════════════════════════════════════════════════════
export const getShippingReport = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    const whereClause = buildWhereClause(conditions);

    const [statusBreakdown, courierPerformance, shippingCosts, avgDeliveryTime] = await Promise.all([
      // Order status funnel
      sequelize.query(
        `SELECT
          status,
          COUNT(*) AS count
        FROM shopify_orders
        ${whereClause}
        GROUP BY status
        ORDER BY count DESC`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Courier performance
      sequelize.query(
        `SELECT
          tracking_carrier,
          COUNT(*) AS total_shipments,
          COUNT(*) FILTER (WHERE status = 'Delivered') AS delivered,
          COUNT(*) FILTER (WHERE status = 'Cancelled' OR status = 'Refunded') AS failed,
          COALESCE(SUM(shipping_charges), 0) AS total_shipping_cost,
          COALESCE(AVG(shipping_charges), 0) AS avg_shipping_cost,
          ROUND(
            COUNT(*) FILTER (WHERE status = 'Delivered') * 100.0 / NULLIF(COUNT(*), 0), 2
          ) AS delivery_rate
        FROM shopify_orders
        ${whereClause} ${conditions.length ? "AND" : "WHERE"} tracking_carrier IS NOT NULL
        GROUP BY tracking_carrier
        ORDER BY total_shipments DESC`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Total shipping costs
      sequelize.query(
        `SELECT
          COALESCE(SUM(shipping_charges), 0) AS total_shipping,
          COALESCE(SUM(cod_charges), 0) AS total_cod_charges,
          COALESCE(SUM(rto_charges), 0) AS total_rto_charges,
          COALESCE(AVG(shipping_charges), 0) AS avg_shipping_per_order
        FROM shopify_orders
        ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Average delivery time (orders that have been delivered)
      sequelize.query(
        `SELECT
          ROUND(AVG(EXTRACT(EPOCH FROM (updated_at - created_at)) / 86400), 1) AS avg_delivery_days
        FROM shopify_orders
        ${whereClause} ${conditions.length ? "AND" : "WHERE"} status = 'Delivered'`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        status_breakdown: statusBreakdown,
        courier_performance: courierPerformance,
        shipping_costs: shippingCosts[0],
        avg_delivery_time: avgDeliveryTime[0],
      },
    });
  } catch (error) {
    console.error("getShippingReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch shipping report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  8. RETURN & NDR REPORT
// ═══════════════════════════════════════════════════════════════
export const getReturnNdrReport = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    const whereClause = buildWhereClause(conditions);
    const ndrWhereClause = whereClause.replace(/created_at/g, '"createdAt"');

    const [returnByStatus, returnByReason, returnBySupplier, ndrByStatus, ndrByReason] = await Promise.all([
      // Returns by status
      sequelize.query(
        `SELECT status, COUNT(*) AS count, COALESCE(SUM(refund_amount), 0) AS refund_amount
        FROM return_orders ${whereClause}
        GROUP BY status ORDER BY count DESC`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Returns by reason
      sequelize.query(
        `SELECT reason, COUNT(*) AS count
        FROM return_orders ${whereClause}
        GROUP BY reason ORDER BY count DESC`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Returns by supplier
      sequelize.query(
        `SELECT
          s.supplier_id, s.name AS supplier_name,
          COUNT(r.return_id) AS return_count,
          COALESCE(SUM(r.refund_amount), 0) AS total_refund
        FROM return_orders r
        JOIN suppliers s ON s.supplier_id = r.supplier_id
        ${whereClause.replace(/created_at/g, "r.created_at")}
        GROUP BY s.supplier_id, s.name
        ORDER BY return_count DESC`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // NDR by status
      sequelize.query(
        `SELECT status, COUNT(*) AS count
        FROM ndr_cases ${ndrWhereClause}
        GROUP BY status ORDER BY count DESC`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // NDR by reason
      sequelize.query(
        `SELECT reason, COUNT(*) AS count
        FROM ndr_cases ${ndrWhereClause}
        GROUP BY reason ORDER BY count DESC`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        returns: {
          by_status: returnByStatus,
          by_reason: returnByReason,
          by_supplier: returnBySupplier,
        },
        ndr: {
          by_status: ndrByStatus,
          by_reason: ndrByReason,
        },
      },
    });
  } catch (error) {
    console.error("getReturnNdrReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch return/NDR report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  9. INVENTORY REPORT
// ═══════════════════════════════════════════════════════════════
export const getInventoryReport = async (req, res) => {
  try {
    const { supplier_id, low_stock_threshold = 10, limit = 100 } = req.query;

    const conditions = [];
    const replacements = { threshold: Number(low_stock_threshold), limit: Number(limit) };

    if (supplier_id) {
      conditions.push(`p.supplier_id = :supplier_id`);
      replacements.supplier_id = supplier_id;
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [summary, lowStock, outOfStock] = await Promise.all([
      // Overall inventory summary
      sequelize.query(
        `SELECT
          COUNT(DISTINCT pv.variant_id) AS total_variants,
          COALESCE(SUM(pv.inventory_quantity), 0) AS total_stock,
          COUNT(DISTINCT pv.variant_id) FILTER (WHERE pv.inventory_quantity = 0) AS out_of_stock_count,
          COUNT(DISTINCT pv.variant_id) FILTER (WHERE pv.inventory_quantity > 0 AND pv.inventory_quantity <= :threshold) AS low_stock_count
        FROM product_variants pv
        JOIN products p ON p.product_id = pv.product_id
        ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Low stock items
      sequelize.query(
        `SELECT
          pv.variant_id, pv.sku, pv.title AS variant_title,
          p.title AS product_title, p.product_id,
          pv.inventory_quantity AS stock,
          s.name AS supplier_name
        FROM product_variants pv
        JOIN products p ON p.product_id = pv.product_id
        JOIN suppliers s ON s.supplier_id = p.supplier_id
        ${whereClause} ${conditions.length ? "AND" : "WHERE"} pv.inventory_quantity > 0 AND pv.inventory_quantity <= :threshold
        ORDER BY pv.inventory_quantity ASC
        LIMIT :limit`,
        { replacements, type: QueryTypes.SELECT }
      ),

      // Out of stock items
      sequelize.query(
        `SELECT
          pv.variant_id, pv.sku, pv.title AS variant_title,
          p.title AS product_title, p.product_id,
          s.name AS supplier_name
        FROM product_variants pv
        JOIN products p ON p.product_id = pv.product_id
        JOIN suppliers s ON s.supplier_id = p.supplier_id
        ${whereClause} ${conditions.length ? "AND" : "WHERE"} pv.inventory_quantity = 0
        ORDER BY p.title ASC
        LIMIT :limit`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        summary: summary[0],
        low_stock: lowStock,
        out_of_stock: outOfStock,
      },
    });
  } catch (error) {
    console.error("getInventoryReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch inventory report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  10. GST / TAX REPORT
// ═══════════════════════════════════════════════════════════════
export const getGstReport = async (req, res) => {
  try {
    const { start_date, end_date, invoice_type } = req.query;
    const conditions = [];
    const replacements = {};

    if (start_date) {
      conditions.push(`invoice_date >= :start_date`);
      replacements.start_date = start_date;
    }
    if (end_date) {
      conditions.push(`invoice_date <= :end_date`);
      replacements.end_date = end_date + " 23:59:59";
    }
    if (invoice_type) {
      conditions.push(`invoice_type = :invoice_type`);
      replacements.invoice_type = invoice_type;
    }

    const whereClause = buildWhereClause(conditions);

    // Check if gst_invoices table exists
    const [tableCheck] = await sequelize.query(
      `SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'gst_invoices') AS exists`,
      { type: QueryTypes.SELECT }
    );

    if (!tableCheck.exists) {
      return res.status(200).json({
        success: true,
        data: {
          summary: { total_invoices: 0, total_taxable: 0, total_cgst: 0, total_sgst: 0, total_igst: 0, total_invoice_value: 0 },
          by_type: [],
          monthly: [],
        },
        note: "GST invoices module not yet initialized"
      });
    }

    const [summary, byType, monthlyBreakdown] = await Promise.all([
      sequelize.query(
        `SELECT
          COUNT(*) AS total_invoices,
          COALESCE(SUM(total_taxable_value), 0) AS total_taxable,
          COALESCE(SUM(total_cgst), 0) AS total_cgst,
          COALESCE(SUM(total_sgst), 0) AS total_sgst,
          COALESCE(SUM(total_igst), 0) AS total_igst,
          COALESCE(SUM(total_invoice_value), 0) AS total_invoice_value
        FROM gst_invoices
        ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      sequelize.query(
        `SELECT
          invoice_type,
          COUNT(*) AS count,
          COALESCE(SUM(total_taxable_value), 0) AS taxable,
          COALESCE(SUM(total_cgst + total_sgst + total_igst), 0) AS total_tax,
          COALESCE(SUM(total_invoice_value), 0) AS invoice_value
        FROM gst_invoices
        ${whereClause}
        GROUP BY invoice_type`,
        { replacements, type: QueryTypes.SELECT }
      ),

      sequelize.query(
        `SELECT
          TO_CHAR(invoice_date, 'YYYY-MM') AS month,
          COUNT(*) AS invoices,
          COALESCE(SUM(total_taxable_value), 0) AS taxable,
          COALESCE(SUM(total_cgst + total_sgst + total_igst), 0) AS total_tax,
          COALESCE(SUM(total_invoice_value), 0) AS invoice_value
        FROM gst_invoices
        ${whereClause}
        GROUP BY month
        ORDER BY month ASC`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        summary: summary[0],
        by_type: byType,
        monthly: monthlyBreakdown,
      },
    });
  } catch (error) {
    console.error("getGstReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch GST report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  11. PLATFORM P&L REPORT
// ═══════════════════════════════════════════════════════════════
export const getPlatformPnlReport = async (req, res) => {
  try {
    const { start_date, end_date, group_by = "month" } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    const whereClause = buildWhereClause(conditions);

    const groupExpr =
      group_by === "day"
        ? `TO_CHAR(created_at, 'YYYY-MM-DD')`
        : group_by === "week"
          ? `TO_CHAR(DATE_TRUNC('week', created_at), 'YYYY-MM-DD')`
          : `TO_CHAR(created_at, 'YYYY-MM')`;

    const [summary, timeSeries] = await Promise.all([
      sequelize.query(
        `SELECT
          COALESCE(SUM(total_price), 0) AS gross_revenue,
          COALESCE(SUM(cost_price), 0) AS total_cogs,
          COALESCE(SUM(platform_margin), 0) AS platform_commission,
          COALESCE(SUM(shipping_charges), 0) AS shipping_costs,
          COALESCE(SUM(cod_charges), 0) AS cod_charges,
          COALESCE(SUM(rto_charges), 0) AS rto_losses,
          COALESCE(SUM(supplier_payout), 0) AS supplier_payouts,
          COALESCE(SUM(platform_margin) - SUM(COALESCE(rto_charges, 0)), 0) AS net_platform_profit
        FROM shopify_orders
        ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      sequelize.query(
        `SELECT
          ${groupExpr} AS period,
          COALESCE(SUM(total_price), 0) AS gross_revenue,
          COALESCE(SUM(platform_margin), 0) AS platform_commission,
          COALESCE(SUM(supplier_payout), 0) AS supplier_payouts,
          COALESCE(SUM(shipping_charges), 0) AS shipping_costs,
          COALESCE(SUM(rto_charges), 0) AS rto_losses,
          COALESCE(SUM(platform_margin) - SUM(COALESCE(rto_charges, 0)), 0) AS net_profit
        FROM shopify_orders
        ${whereClause}
        GROUP BY period
        ORDER BY period ASC`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    return res.status(200).json({
      success: true,
      data: { summary: summary[0], timeSeries },
    });
  } catch (error) {
    console.error("getPlatformPnlReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch P&L report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  12. ORDER EXPORT (CSV-ready data)
// ═══════════════════════════════════════════════════════════════
export const getOrderExportData = async (req, res) => {
  try {
    const {
      start_date,
      end_date,
      status,
      supplier_id,
      dropshipper_id,
      payment_method,
      limit = 5000,
    } = req.query;

    const { conditions, replacements } = buildDateRange(start_date, end_date);

    if (status) {
      conditions.push(`o.status = :status`);
      replacements.status = status;
    }
    if (supplier_id) {
      conditions.push(`o.supplier_id = :supplier_id`);
      replacements.supplier_id = supplier_id;
    }
    if (dropshipper_id) {
      conditions.push(`o.dropshipper_id = :dropshipper_id`);
      replacements.dropshipper_id = dropshipper_id;
    }
    if (payment_method) {
      conditions.push(`o.payment_method = :payment_method`);
      replacements.payment_method = payment_method;
    }

    replacements.limit = Number(limit);
    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ").replace(/created_at/g, "o.created_at")}` : "";

    const data = await sequelize.query(
      `SELECT
        o.order_id,
        o.shopify_order_name,
        o.shopify_order_number,
        o.status,
        o.dropshipper_order_status,
        o.payment_method,
        o.payment_status,
        o.total_price,
        o.cost_price,
        o.platform_margin,
        o.supplier_payout,
        o.shipping_charges,
        o.awb_code,
        o.tracking_carrier,
        o.tracking_number,
        o.customer_first_name,
        o.customer_last_name,
        o.customer_email,
        o.customer_phone,
        o.shipping_address,
        s.name AS supplier_name,
        o.created_at,
        o.updated_at
      FROM shopify_orders o
      LEFT JOIN suppliers s ON s.supplier_id = o.supplier_id
      ${whereClause}
      ORDER BY o.created_at DESC
      LIMIT :limit`,
      { replacements, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    console.error("getOrderExportData error:", error);
    return res.status(500).json({ success: false, message: "Failed to export order data" });
  }
};

async function fetchAdminUnifiedAnalyticsData({
  start_date,
  end_date,
  group_by = "day",
}) {
  const orderConditions = [];
  const orderReplacements = {};
  if (start_date) {
    orderConditions.push("o.created_at >= :start_date");
    orderReplacements.start_date = start_date;
  }
  if (end_date) {
    orderConditions.push("o.created_at <= :end_date");
    orderReplacements.end_date = `${end_date} 23:59:59`;
  }

  const orderWhere = orderConditions.length
    ? `WHERE ${orderConditions.join(" AND ")}`
    : "";
  const orderJoinCondition = orderConditions.length
    ? `AND ${orderConditions.join(" AND ")}`
    : "";

  const returnConditions = [];
  const returnReplacements = {};
  if (start_date) {
    returnConditions.push("created_at >= :start_date");
    returnReplacements.start_date = start_date;
  }
  if (end_date) {
    returnConditions.push("created_at <= :end_date");
    returnReplacements.end_date = `${end_date} 23:59:59`;
  }
  const returnWhere = buildWhereClause(returnConditions);

  const ndrConditions = [];
  const ndrReplacements = {};
  if (start_date) {
    ndrConditions.push(`n."createdAt" >= :start_date`);
    ndrReplacements.start_date = start_date;
  }
  if (end_date) {
    ndrConditions.push(`n."createdAt" <= :end_date`);
    ndrReplacements.end_date = `${end_date} 23:59:59`;
  }
  const ndrWhere = ndrConditions.length
    ? `WHERE ${ndrConditions.join(" AND ")}`
    : "";

  const groupExpr =
    group_by === "month"
      ? `TO_CHAR(o.created_at, 'YYYY-MM')`
      : group_by === "week"
        ? `TO_CHAR(DATE_TRUNC('week', o.created_at), 'YYYY-MM-DD')`
        : `TO_CHAR(o.created_at, 'YYYY-MM-DD')`;

  const previousRange = resolvePreviousRange(start_date, end_date);

  const [
    salesSummaryRows,
    salesTimeSeriesRows,
    stateRows,
    supplierRows,
    paymentMethodRows,
    returnReasonRows,
    ndrReasonRows,
    fraudCaseRows,
    previousRevenueRows,
  ] = await Promise.all([
    sequelize.query(
      `SELECT
        COUNT(*) AS total_orders,
        COUNT(*) FILTER (WHERE o.status = 'Delivered') AS delivered_orders,
        COUNT(*) FILTER (WHERE o.status = 'Cancelled') AS cancelled_orders,
        COUNT(*) FILTER (WHERE o.status = 'Refunded') AS refunded_orders,
        COALESCE(SUM(o.total_price), 0) AS total_revenue,
        COALESCE(SUM(o.cost_price), 0) AS total_cost,
        COALESCE(SUM(o.platform_margin), 0) AS total_platform_margin,
        COALESCE(SUM(o.supplier_payout), 0) AS total_supplier_payout,
        COALESCE(SUM(o.shipping_charges), 0) AS total_shipping_charges,
        COALESCE(SUM(o.rto_charges), 0) AS total_rto_charges,
        COALESCE(AVG(o.total_price), 0) AS avg_order_value,
        COALESCE(SUM(o.platform_margin) - SUM(COALESCE(o.rto_charges, 0)), 0) AS net_profit
      FROM shopify_orders o
      ${orderWhere}`,
      { replacements: orderReplacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT
        ${groupExpr} AS period,
        COUNT(*) AS total_orders,
        COALESCE(SUM(o.total_price), 0) AS gmv,
        COALESCE(SUM(o.platform_margin), 0) AS platform_margin,
        COALESCE(SUM(o.rto_charges), 0) AS rto_charges,
        COALESCE(SUM(o.platform_margin) - SUM(COALESCE(o.rto_charges, 0)), 0) AS net_profit
      FROM shopify_orders o
      ${orderWhere}
      GROUP BY period
      ORDER BY period ASC`,
      { replacements: orderReplacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `WITH rto_orders AS (
        SELECT DISTINCT soi.order_id
        FROM ndr_cases n
        JOIN shopify_order_items soi ON soi.item_id = n.order_item_id
        WHERE n.status = 'rto'
      )
      SELECT
        ${ORDER_STATE_SQL("o")} AS state_name,
        COUNT(*) AS total_orders,
        COALESCE(SUM(o.total_price), 0) AS gmv,
        COUNT(*) FILTER (WHERE rto.order_id IS NOT NULL) AS rto_orders,
        ROUND(
          COUNT(*) FILTER (WHERE rto.order_id IS NOT NULL) * 100.0 / NULLIF(COUNT(*), 0),
          2
        ) AS rto_rate
      FROM shopify_orders o
      LEFT JOIN rto_orders rto ON rto.order_id = o.order_id
      ${orderWhere}
      GROUP BY state_name
      ORDER BY total_orders DESC, state_name ASC`,
      { replacements: orderReplacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT
        s.supplier_id,
        s.name AS supplier_name,
        COUNT(o.order_id) AS total_orders,
        COUNT(o.order_id) FILTER (WHERE o.status = 'Delivered') AS delivered_orders,
        COUNT(o.order_id) FILTER (WHERE o.status = 'Cancelled') AS cancelled_orders,
        COALESCE(SUM(o.total_price), 0) AS total_revenue,
        COALESCE(SUM(o.platform_margin), 0) AS platform_margin,
        COALESCE(SUM(o.rto_charges), 0) AS total_rto_charges,
        ROUND(
          COUNT(o.order_id) FILTER (WHERE o.status = 'Delivered') * 100.0 / NULLIF(COUNT(o.order_id), 0),
          2
        ) AS delivery_rate,
        ROUND(
          COUNT(o.order_id) FILTER (WHERE o.status = 'Cancelled') * 100.0 / NULLIF(COUNT(o.order_id), 0),
          2
        ) AS cancellation_rate
      FROM suppliers s
      LEFT JOIN shopify_orders o
        ON o.supplier_id = s.supplier_id
        ${orderJoinCondition}
      GROUP BY s.supplier_id, s.name
      HAVING COUNT(o.order_id) > 0
      ORDER BY total_revenue DESC`,
      { replacements: orderReplacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT
        CASE
          WHEN NULLIF(TRIM(o.payment_method::text), '') IS NULL THEN 'Unknown'
          WHEN UPPER(TRIM(o.payment_method::text)) IN ('COD', 'CASH', 'CASH ON DELIVERY') THEN 'COD'
          WHEN UPPER(TRIM(o.payment_method::text)) IN ('PREPAID', 'PRE-PAID') THEN 'Prepaid'
          ELSE INITCAP(REPLACE(TRIM(o.payment_method::text), '_', ' '))
        END AS payment_method,
        COUNT(*) AS order_count,
        COALESCE(SUM(o.total_price), 0) AS total_revenue
      FROM shopify_orders o
      ${orderWhere}
      GROUP BY 1
      ORDER BY order_count DESC, total_revenue DESC`,
      { replacements: orderReplacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT
        reason,
        COUNT(*) AS case_count
      FROM return_orders
      ${returnWhere}
      GROUP BY reason
      ORDER BY case_count DESC`,
      { replacements: returnReplacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT
        n.reason,
        COUNT(*) AS case_count
      FROM ndr_cases n
      ${ndrWhere}
      GROUP BY n.reason
      ORDER BY case_count DESC`,
      { replacements: ndrReplacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT
        n.ndr_id,
        n.reason,
        n.status AS ndr_status,
        n."createdAt" AS created_at,
        so.order_id,
        so.shopify_order_name,
        so.payment_method,
        so.status AS order_status,
        ${ORDER_STATE_SQL("so")} AS state_name,
        COALESCE(so.total_price, 0) AS order_value
      FROM ndr_cases n
      JOIN shopify_order_items soi ON soi.item_id = n.order_item_id
      JOIN shopify_orders so ON so.order_id = soi.order_id
      ${ndrWhere} ${ndrWhere ? "AND" : "WHERE"} n.reason = 'fake_order'
      ORDER BY n."createdAt" DESC`,
      { replacements: ndrReplacements, type: QueryTypes.SELECT },
    ),
    previousRange
      ? sequelize.query(
          `SELECT
            COALESCE(SUM(o.total_price), 0) AS total_revenue
          FROM shopify_orders o
          WHERE o.created_at >= :prev_start_date
            AND o.created_at <= :prev_end_date`,
          {
            replacements: {
              prev_start_date: previousRange.start,
              prev_end_date: `${previousRange.end} 23:59:59`,
            },
            type: QueryTypes.SELECT,
          },
        )
      : Promise.resolve([{ total_revenue: 0 }]),
  ]);

  const summaryRaw = salesSummaryRows?.[0] || {};
  const summary = {
    total_orders: toNumberSafe(summaryRaw.total_orders),
    delivered_orders: toNumberSafe(summaryRaw.delivered_orders),
    cancelled_orders: toNumberSafe(summaryRaw.cancelled_orders),
    refunded_orders: toNumberSafe(summaryRaw.refunded_orders),
    total_revenue: toNumberSafe(summaryRaw.total_revenue),
    total_cost: toNumberSafe(summaryRaw.total_cost),
    total_platform_margin: toNumberSafe(summaryRaw.total_platform_margin),
    total_supplier_payout: toNumberSafe(summaryRaw.total_supplier_payout),
    total_shipping_charges: toNumberSafe(summaryRaw.total_shipping_charges),
    total_rto_charges: toNumberSafe(summaryRaw.total_rto_charges),
    avg_order_value: toNumberSafe(summaryRaw.avg_order_value),
    net_profit: toNumberSafe(summaryRaw.net_profit),
  };

  const previousRevenue = toNumberSafe(previousRevenueRows?.[0]?.total_revenue);
  const gmvChangePct =
    previousRevenue > 0
      ? Number((((summary.total_revenue - previousRevenue) / previousRevenue) * 100).toFixed(2))
      : summary.total_revenue > 0
        ? 100
        : 0;

  const salesTimeSeries = (salesTimeSeriesRows || []).map((row) => ({
    period: String(row.period || ""),
    total_orders: toNumberSafe(row.total_orders),
    gmv: toNumberSafe(row.gmv),
    platform_margin: toNumberSafe(row.platform_margin),
    rto_charges: toNumberSafe(row.rto_charges),
    net_profit: toNumberSafe(row.net_profit),
  }));

  const statePerformance = (stateRows || []).map((row) => ({
    state_name: String(row.state_name || "Unknown"),
    total_orders: toNumberSafe(row.total_orders),
    gmv: toNumberSafe(row.gmv),
    rto_orders: toNumberSafe(row.rto_orders),
    rto_rate: toNumberSafe(row.rto_rate),
  }));

  const supplierPerformance = (supplierRows || []).map((row) => ({
    supplier_id: String(row.supplier_id || ""),
    supplier_name: String(row.supplier_name || "Unknown"),
    total_orders: toNumberSafe(row.total_orders),
    delivered_orders: toNumberSafe(row.delivered_orders),
    cancelled_orders: toNumberSafe(row.cancelled_orders),
    total_revenue: toNumberSafe(row.total_revenue),
    platform_margin: toNumberSafe(row.platform_margin),
    total_rto_charges: toNumberSafe(row.total_rto_charges),
    delivery_rate: toNumberSafe(row.delivery_rate),
    cancellation_rate: toNumberSafe(row.cancellation_rate),
  }));

  const paymentBreakdown = (paymentMethodRows || []).map((row) => ({
    payment_method: String(row.payment_method || "Unknown"),
    order_count: toNumberSafe(row.order_count),
    total_revenue: toNumberSafe(row.total_revenue),
  }));

  const returnsByReason = (returnReasonRows || []).map((row) => ({
    reason: String(row.reason || "other"),
    case_count: toNumberSafe(row.case_count),
  }));

  const ndrByReason = (ndrReasonRows || []).map((row) => ({
    reason: String(row.reason || "other"),
    case_count: toNumberSafe(row.case_count),
  }));

  const fraudCases = (fraudCaseRows || []).map((row) => ({
    ndr_id: String(row.ndr_id || ""),
    reason: String(row.reason || ""),
    ndr_status: String(row.ndr_status || ""),
    created_at: row.created_at || null,
    order_id: String(row.order_id || ""),
    shopify_order_name: String(row.shopify_order_name || ""),
    payment_method: String(row.payment_method || ""),
    order_status: String(row.order_status || ""),
    state_name: String(row.state_name || "Unknown"),
    order_value: toNumberSafe(row.order_value),
  }));

  const fraudFlaggedCount = fraudCases.length;
  const fraudResolvedCount = fraudCases.filter((item) =>
    ["closed", "rto"].includes(item.ndr_status?.toLowerCase()),
  ).length;
  const fraudAtRiskValue = fraudCases.reduce((sum, item) => sum + item.order_value, 0);
  const fraudBlockedValue = fraudCases
    .filter((item) => item.ndr_status?.toLowerCase() === "rto")
    .reduce((sum, item) => sum + item.order_value, 0);

  const fraudRate = summary.total_orders
    ? Number(((fraudFlaggedCount * 100) / summary.total_orders).toFixed(2))
    : 0;
  const fraudDetectionRate = fraudFlaggedCount
    ? Number(((fraudResolvedCount * 100) / fraudFlaggedCount).toFixed(2))
    : 0;

  const topState = [...statePerformance].sort(
    (a, b) => b.total_orders - a.total_orders || b.gmv - a.gmv,
  )[0] || null;

  const worstRtoState = [...statePerformance]
    .filter((row) => row.total_orders > 0)
    .sort(
      (a, b) =>
        b.rto_rate - a.rto_rate ||
        b.total_orders - a.total_orders ||
        b.rto_orders - a.rto_orders,
    )[0] || null;

  const bestSupplier = [...supplierPerformance].sort(
    (a, b) =>
      b.delivery_rate - a.delivery_rate ||
      b.total_orders - a.total_orders ||
      b.total_revenue - a.total_revenue,
  )[0] || null;

  return {
    range: {
      start_date: start_date || null,
      end_date: end_date || null,
      previous_start_date: previousRange?.start || null,
      previous_end_date: previousRange?.end || null,
    },
    overview: {
      total_gmv: summary.total_revenue,
      previous_gmv: previousRevenue,
      gmv_change_pct: gmvChangePct,
      top_state: topState,
      best_supplier: bestSupplier,
      worst_rto_state: worstRtoState,
      overall_rto_rate: summary.total_orders
        ? Number(
            (
              ((statePerformance.reduce((sum, row) => sum + row.rto_orders, 0) /
                summary.total_orders) *
                100)
            ).toFixed(2),
          )
        : 0,
    },
    sales: {
      summary,
      time_series: salesTimeSeries,
    },
    suppliers: supplierPerformance,
    rto: {
      state_performance: statePerformance,
      top_states: [...statePerformance]
        .sort((a, b) => b.total_orders - a.total_orders)
        .slice(0, 8),
      returns_by_reason: returnsByReason,
      ndr_by_reason: ndrByReason,
    },
    fraud: {
      summary: {
        flagged_cases: fraudFlaggedCount,
        resolved_cases: fraudResolvedCount,
        fraud_rate: fraudRate,
        detection_rate: fraudDetectionRate,
        at_risk_value: Number(fraudAtRiskValue.toFixed(2)),
        blocked_value: Number(fraudBlockedValue.toFixed(2)),
      },
      cases: fraudCases,
    },
    payments: paymentBreakdown,
  };
}

export const getAdminUnifiedAnalyticsOverview = async (req, res) => {
  try {
    const { start_date, end_date, group_by = "day" } = req.query;
    const data = await fetchAdminUnifiedAnalyticsData({
      start_date,
      end_date,
      group_by,
    });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("getAdminUnifiedAnalyticsOverview error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch analytics overview",
    });
  }
};

export const exportAdminUnifiedAnalytics = async (req, res) => {
  try {
    const {
      start_date,
      end_date,
      group_by = "day",
      dataset = "master",
      format = "csv",
    } = req.query;

    const normalizedDataset = String(dataset || "master").toLowerCase();
    const normalizedFormat = String(format || "csv").toLowerCase();

    if (!["master", "sales", "suppliers", "rto"].includes(normalizedDataset)) {
      return res.status(400).json({
        success: false,
        message: "Invalid dataset. Use master, sales, suppliers, or rto.",
      });
    }

    if (!["csv", "xlsx"].includes(normalizedFormat)) {
      return res.status(400).json({
        success: false,
        message: "Invalid format. Use csv or xlsx.",
      });
    }

    const analytics = await fetchAdminUnifiedAnalyticsData({
      start_date,
      end_date,
      group_by,
    });

    const suffix = start_date && end_date
      ? `${start_date}_to_${end_date}`
      : new Date().toISOString().slice(0, 10);
    const fileBase = `unicsi_${normalizedDataset}_analytics_${suffix}`;

    if (normalizedFormat === "csv") {
      if (normalizedDataset === "sales") {
        const csv = toCsv(
          ["Period", "Total Orders", "GMV", "Platform Margin", "RTO Charges", "Net Profit"],
          analytics.sales.time_series.map((row) => [
            row.period,
            row.total_orders,
            row.gmv,
            row.platform_margin,
            row.rto_charges,
            row.net_profit,
          ]),
        );
        return sendCsvFile(res, fileBase, csv);
      }

      if (normalizedDataset === "suppliers") {
        const csv = toCsv(
          [
            "Supplier ID",
            "Supplier Name",
            "Total Orders",
            "Delivered Orders",
            "Cancelled Orders",
            "Delivery Rate %",
            "Cancellation Rate %",
            "Total Revenue",
            "Platform Margin",
            "RTO Charges",
          ],
          analytics.suppliers.map((row) => [
            row.supplier_id,
            row.supplier_name,
            row.total_orders,
            row.delivered_orders,
            row.cancelled_orders,
            row.delivery_rate,
            row.cancellation_rate,
            row.total_revenue,
            row.platform_margin,
            row.total_rto_charges,
          ]),
        );
        return sendCsvFile(res, fileBase, csv);
      }

      if (normalizedDataset === "rto") {
        const csv = toSectionedCsv([
          {
            title: "State-wise RTO",
            headers: ["State", "Total Orders", "RTO Orders", "RTO %", "GMV"],
            rows: analytics.rto.state_performance.map((row) => [
              row.state_name,
              row.total_orders,
              row.rto_orders,
              row.rto_rate,
              row.gmv,
            ]),
          },
          {
            title: "Returns By Reason",
            headers: ["Reason", "Cases"],
            rows: analytics.rto.returns_by_reason.map((row) => [
              row.reason,
              row.case_count,
            ]),
          },
          {
            title: "NDR By Reason",
            headers: ["Reason", "Cases"],
            rows: analytics.rto.ndr_by_reason.map((row) => [
              row.reason,
              row.case_count,
            ]),
          },
        ]);
        return sendCsvFile(res, fileBase, csv);
      }

      const masterCsv = toSectionedCsv([
        {
          title: "Overview",
          headers: [
            "GMV",
            "Previous GMV",
            "GMV Change %",
            "Top State",
            "Top State Orders",
            "Best Supplier",
            "Best Supplier Delivery %",
            "Worst RTO State",
            "Worst RTO %",
          ],
          rows: [[
            analytics.overview.total_gmv,
            analytics.overview.previous_gmv,
            analytics.overview.gmv_change_pct,
            analytics.overview.top_state?.state_name || "",
            analytics.overview.top_state?.total_orders || 0,
            analytics.overview.best_supplier?.supplier_name || "",
            analytics.overview.best_supplier?.delivery_rate || 0,
            analytics.overview.worst_rto_state?.state_name || "",
            analytics.overview.worst_rto_state?.rto_rate || 0,
          ]],
        },
        {
          title: "Sales Trend",
          headers: ["Period", "Orders", "GMV", "Net Profit"],
          rows: analytics.sales.time_series.map((row) => [
            row.period,
            row.total_orders,
            row.gmv,
            row.net_profit,
          ]),
        },
        {
          title: "Supplier Scorecard",
          headers: ["Supplier", "Orders", "Delivery %", "Revenue", "RTO Charges"],
          rows: analytics.suppliers.map((row) => [
            row.supplier_name,
            row.total_orders,
            row.delivery_rate,
            row.total_revenue,
            row.total_rto_charges,
          ]),
        },
        {
          title: "State RTO",
          headers: ["State", "Orders", "RTO Orders", "RTO %", "GMV"],
          rows: analytics.rto.state_performance.map((row) => [
            row.state_name,
            row.total_orders,
            row.rto_orders,
            row.rto_rate,
            row.gmv,
          ]),
        },
      ]);
      return sendCsvFile(res, fileBase, masterCsv);
    }

    if (normalizedDataset === "sales") {
      return sendXlsxFile(res, fileBase, [
        { name: "Summary", rows: [analytics.sales.summary] },
        { name: "Trend", rows: analytics.sales.time_series },
      ]);
    }

    if (normalizedDataset === "suppliers") {
      return sendXlsxFile(res, fileBase, [
        { name: "Supplier Scorecard", rows: analytics.suppliers },
      ]);
    }

    if (normalizedDataset === "rto") {
      return sendXlsxFile(res, fileBase, [
        { name: "State RTO", rows: analytics.rto.state_performance },
        { name: "Returns Reasons", rows: analytics.rto.returns_by_reason },
        { name: "NDR Reasons", rows: analytics.rto.ndr_by_reason },
      ]);
    }

    return sendXlsxFile(res, fileBase, [
      { name: "Overview", rows: [analytics.overview] },
      { name: "Sales Trend", rows: analytics.sales.time_series },
      { name: "Suppliers", rows: analytics.suppliers },
      { name: "State RTO", rows: analytics.rto.state_performance },
    ]);
  } catch (error) {
    console.error("exportAdminUnifiedAnalytics error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to export analytics data",
    });
  }
};

// ═══════════════════════════════════════════════════════════════
//  13. SUPPLIER OWN REPORT (scoped to their data)
// ═══════════════════════════════════════════════════════════════
const ADMIN_CUSTOM_REPORT_HANDLERS = {
  dashboard: {
    label: "Dashboard Overview",
    handler: getDashboardOverview,
    filters: ["start_date", "end_date"],
  },
  sales: {
    label: "Sales Report",
    handler: getSalesReport,
    filters: [
      "start_date",
      "end_date",
      "group_by",
      "supplier_id",
      "dropshipper_id",
      "status",
      "payment_method",
    ],
  },
  suppliers: {
    label: "Supplier Performance",
    handler: getSupplierPerformanceReport,
    filters: ["start_date", "end_date", "supplier_id"],
  },
  dropshippers: {
    label: "Dropshipper Performance",
    handler: getDropshipperPerformanceReport,
    filters: ["start_date", "end_date", "dropshipper_id"],
  },
  products: {
    label: "Product Performance",
    handler: getProductPerformanceReport,
    filters: ["start_date", "end_date", "supplier_id"],
  },
  payments: {
    label: "Payments Report",
    handler: getPaymentReport,
    filters: ["start_date", "end_date"],
  },
  shipping: {
    label: "Shipping Report",
    handler: getShippingReport,
    filters: ["start_date", "end_date"],
  },
  returns: {
    label: "RTO & Returns Report",
    handler: getReturnNdrReport,
    filters: ["start_date", "end_date"],
  },
  inventory: {
    label: "Inventory Report",
    handler: getInventoryReport,
    filters: ["supplier_id"],
  },
  gst: {
    label: "GST Report",
    handler: getGstReport,
    filters: ["start_date", "end_date"],
  },
  pnl: {
    label: "Platform P&L",
    handler: getPlatformPnlReport,
    filters: ["start_date", "end_date", "group_by"],
  },
  orders: {
    label: "Detailed Orders Report",
    handler: getOrderExportData,
    filters: [
      "start_date",
      "end_date",
      "supplier_id",
      "dropshipper_id",
      "status",
      "payment_method",
    ],
  },
  analytics: {
    label: "Unified Analytics",
    handler: getAdminUnifiedAnalyticsOverview,
    filters: ["start_date", "end_date", "group_by"],
  },
};

const ADMIN_CUSTOM_FULL_SNAPSHOT_KEYS = [
  "dashboard",
  "sales",
  "suppliers",
  "dropshippers",
  "products",
  "orders",
  "payments",
  "shipping",
  "returns",
  "pnl",
  "gst",
];

const CUSTOM_REPORT_FILTER_KEYS = [
  "start_date",
  "end_date",
  "group_by",
  "supplier_id",
  "dropshipper_id",
  "status",
  "payment_method",
  "limit",
];

const CUSTOM_REPORT_SNAPSHOT_STRICT_FILTER_KEYS = [
  "supplier_id",
  "dropshipper_id",
  "status",
  "payment_method",
];

const pickCustomReportFilters = (query = {}) => {
  const filters = {};
  for (const key of CUSTOM_REPORT_FILTER_KEYS) {
    const raw = query?.[key];
    if (raw === undefined || raw === null) continue;
    const value = String(raw).trim();
    if (!value) continue;
    filters[key] = value;
  }
  return filters;
};

const hasNonEmptyCustomFilterValue = (value) =>
  value !== undefined && value !== null && String(value).trim().length > 0;

const getCompatibleCustomSnapshotKeys = (filters = {}) =>
  ADMIN_CUSTOM_FULL_SNAPSHOT_KEYS.filter((key) => {
    const definition = ADMIN_CUSTOM_REPORT_HANDLERS[key];
    if (!definition) return false;
    return CUSTOM_REPORT_SNAPSHOT_STRICT_FILTER_KEYS.every((filterKey) => {
      if (!hasNonEmptyCustomFilterValue(filters[filterKey])) return true;
      return definition.filters.includes(filterKey);
    });
  });

const invokeReportHandlerData = async (handler, query) =>
  await new Promise((resolve, reject) => {
    let statusCode = 200;
    let settled = false;

    const safeResolve = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const safeReject = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    const mockRes = {
      status(code) {
        statusCode = Number(code) || 500;
        return this;
      },
      json(body) {
        if (statusCode >= 400 || body?.success === false) {
          safeReject(
            new Error(body?.message || `Report request failed with status ${statusCode}`),
          );
          return this;
        }
        safeResolve(body?.data ?? null);
        return this;
      },
    };

    Promise.resolve(handler({ query }, mockRes)).catch((error) => {
      safeReject(error instanceof Error ? error : new Error("Failed to fetch report data"));
    });
  });

export const exportAdminCustomReportWorkbook = async (req, res) => {
  try {
    const report = String(req.query.report || "all_reports").toLowerCase();
    const normalizedReport = report === "all-reports" ? "all_reports" : report;
    const filters = pickCustomReportFilters(req.query);
    const suffix =
      filters.start_date && filters.end_date
        ? `${filters.start_date}_to_${filters.end_date}`
        : new Date().toISOString().slice(0, 10);

    let workbookSections = [];
    let reportSlug = normalizedReport;

    if (normalizedReport === "all_reports") {
      const fullSnapshotPayload = {};
      const compatibleReportKeys = getCompatibleCustomSnapshotKeys(filters);

      for (const key of compatibleReportKeys) {
        const definition = ADMIN_CUSTOM_REPORT_HANDLERS[key];
        if (!definition) continue;
        try {
          const data = await invokeReportHandlerData(definition.handler, filters);
          fullSnapshotPayload[definition.label] = data;
        } catch (error) {
          fullSnapshotPayload[definition.label] = {
            __error: error instanceof Error ? error.message : "Failed to load report data",
          };
        }
      }

      workbookSections = Object.entries(fullSnapshotPayload).flatMap(([label, reportData]) =>
        extractSectionsForWorkbook(reportData, label),
      );
      reportSlug = "all-reports";
    } else {
      const definition = ADMIN_CUSTOM_REPORT_HANDLERS[normalizedReport];
      if (!definition) {
        return res.status(400).json({
          success: false,
          message: "Invalid report. Use all_reports or a supported report key.",
        });
      }

      const payload = await invokeReportHandlerData(definition.handler, filters);
      workbookSections = extractSectionsForWorkbook(payload, definition.label);
      reportSlug = normalizedReport;
    }

    const usedSheetNames = new Set();
    const sheets = workbookSections.map((section, index) => ({
      name: uniqueSheetName(section.title, usedSheetNames, `Sheet ${index + 1}`),
      rows:
        Array.isArray(section.rows) && section.rows.length > 0
          ? section.rows
          : [{ note: "No data available for selected filters" }],
    }));

    if (!sheets.length) {
      sheets.push({
        name: uniqueSheetName("Summary", usedSheetNames, "Summary"),
        rows: [{ note: "No data available for selected filters" }],
      });
    }

    const filename = `custom_report_${reportSlug}_${suffix}`;
    return sendXlsxFile(res, filename, sheets);
  } catch (error) {
    console.error("exportAdminCustomReportWorkbook error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to export custom report workbook",
    });
  }
};

export const getSupplierOwnReport = async (req, res) => {
  try {
    const supplierId = req.user.supplierId;
    const { start_date, end_date } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    conditions.push(`supplier_id = :supplier_id`);
    conditions.push(`dropshipper_order_status != 'Pending'`);
    replacements.supplier_id = supplierId;

    const whereClause = buildWhereClause(conditions);

    const [orderStats, revenueStats, productStats] = await Promise.all([
      sequelize.query(
        `SELECT
          COUNT(*) AS total_orders,
          COUNT(*) FILTER (WHERE status = 'Delivered') AS delivered,
          COUNT(*) FILTER (WHERE status = 'Pending') AS pending,
          COUNT(*) FILTER (WHERE status = 'Dispatched' OR status = 'In_Transit') AS in_transit,
          COUNT(*) FILTER (WHERE status = 'Cancelled') AS cancelled,
          COUNT(*) FILTER (WHERE status = 'Refunded') AS refunded
        FROM shopify_orders ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      sequelize.query(
        `SELECT
          COALESCE(SUM(total_price), 0) AS total_revenue,
          COALESCE(SUM(supplier_payout), 0) AS total_payout,
          COALESCE(SUM(shipping_charges), 0) AS total_shipping,
          COALESCE(AVG(total_price), 0) AS avg_order_value
        FROM shopify_orders ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      sequelize.query(
        `SELECT
          COUNT(*) AS total_products,
          COUNT(*) FILTER (WHERE approval_status = 'approved') AS approved,
          COUNT(*) FILTER (WHERE approval_status = 'submitted') AS pending_review,
          COUNT(*) FILTER (WHERE lifecycle_status = 'active') AS active
        FROM products WHERE supplier_id = :supplier_id`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    // Build a separate whereClause for return_orders (no dropshipper_order_status column)
    const returnConditions = [];
    const returnReplacements = { supplier_id: supplierId };
    if (start_date) { returnConditions.push(`created_at >= :start_date`); returnReplacements.start_date = start_date; }
    if (end_date) { returnConditions.push(`created_at <= :end_date`); returnReplacements.end_date = end_date; }
    returnConditions.push(`supplier_id = :supplier_id`);
    const returnWhereClause = buildWhereClause(returnConditions);

    let returnStats = [{ total_returns: 0, total_refund: 0, pending_returns: 0 }];
    try {
      returnStats = await sequelize.query(
        `SELECT
          COUNT(*) AS total_returns,
          COALESCE(SUM(refund_amount), 0) AS total_refund,
          COUNT(*) FILTER (WHERE status = 'requested') AS pending_returns
        FROM return_orders ${returnWhereClause}`,
        { replacements: returnReplacements, type: QueryTypes.SELECT }
      );
    } catch (_) { /* table may not exist yet */ }

    return res.status(200).json({
      success: true,
      data: {
        orders: orderStats[0],
        revenue: revenueStats[0],
        products: productStats[0],
        returns: returnStats[0],
      },
    });
  } catch (error) {
    console.error("getSupplierOwnReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch supplier report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  14. SUPPLIER SALES TIME SERIES (scoped)
// ═══════════════════════════════════════════════════════════════
export const getSupplierSalesTimeSeries = async (req, res) => {
  try {
    const supplierId = req.user.supplierId;
    const { start_date, end_date, group_by = "day" } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    conditions.push(`supplier_id = :supplier_id`);
    conditions.push(`dropshipper_order_status != 'Pending'`);
    replacements.supplier_id = supplierId;

    const whereClause = buildWhereClause(conditions);

    const groupExpr =
      group_by === "month"
        ? `TO_CHAR(created_at, 'YYYY-MM')`
        : group_by === "week"
          ? `TO_CHAR(DATE_TRUNC('week', created_at), 'YYYY-MM-DD')`
          : `TO_CHAR(created_at, 'YYYY-MM-DD')`;

    const data = await sequelize.query(
      `SELECT
        ${groupExpr} AS period,
        COUNT(*) AS total_orders,
        COUNT(*) FILTER (WHERE status = 'Delivered') AS delivered,
        COUNT(*) FILTER (WHERE status = 'Cancelled') AS cancelled,
        COALESCE(SUM(total_price), 0) AS revenue,
        COALESCE(SUM(supplier_payout), 0) AS payout,
        COALESCE(SUM(shipping_charges), 0) AS shipping
      FROM shopify_orders
      ${whereClause}
      GROUP BY period
      ORDER BY period ASC`,
      { replacements, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("getSupplierSalesTimeSeries error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch sales data" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  15. SUPPLIER TOP PRODUCTS (scoped)
// ═══════════════════════════════════════════════════════════════
export const getSupplierTopProducts = async (req, res) => {
  try {
    const supplierId = req.user.supplierId;
    const { start_date, end_date, limit = 20 } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    conditions.push(`i.supplier_id = :supplier_id`);
    conditions.push(`o.dropshipper_order_status != 'Pending'`);
    replacements.supplier_id = supplierId;
    replacements.limit = Number(limit);

    const dateFilter = conditions.length ? `AND ${conditions.join(" AND ").replace(/created_at/g, "o.created_at")}` : "";

    const data = await sequelize.query(
      `SELECT
        i.product_id,
        i.title AS product_title,
        i.sku,
        SUM(i.quantity) AS total_qty_sold,
        COALESCE(SUM(i.price * i.quantity), 0) AS total_revenue,
        COUNT(DISTINCT o.order_id) AS order_count
      FROM shopify_order_items i
      JOIN shopify_orders o ON o.order_id = i.order_id ${dateFilter}
      GROUP BY i.product_id, i.title, i.sku
      ORDER BY total_revenue DESC
      LIMIT :limit`,
      { replacements, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("getSupplierTopProducts error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch top products" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  16. DROPSHIPPER OWN REPORT (scoped to their data)
// ═══════════════════════════════════════════════════════════════

// ─── 15D. Supplier XLSX Export (Sales / GST / Aggregated) ────
export const exportSupplierReport = async (req, res) => {
  try {
    const supplierId = req.user.supplierId;
    const { report_type, start_date, end_date } = req.query;

    if (!["sales", "gst", "aggregated"].includes(report_type)) {
      return res.status(400).json({ success: false, message: "Invalid report_type. Must be sales, gst, or aggregated." });
    }

    const { generateReport } = await import("../services/reportGenerationService.js");
    const workbook = await generateReport(report_type, supplierId, start_date, end_date);

    const dateStr = new Date().toISOString().slice(0, 10);
    const range = start_date && end_date ? `(${start_date}_${end_date})` : "";
    const label = report_type === "sales" ? "SalesReport"
      : report_type === "gst" ? "GST_Report"
      : "Aggregated_Report";
    const filename = `${label}_${dateStr}${range}.xlsx`;

    // Log download history (fire-and-forget)
    try {
      const { default: ReportDownloadHistory } = await import("../models/reportDownloadHistory.js");
      await ReportDownloadHistory.create({
        supplier_id: supplierId,
        report_type,
        start_date: start_date || null,
        end_date: end_date || null,
        file_name: filename,
      });
    } catch (logErr) {
      console.error("Failed to log report download:", logErr.message);
    }

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    const buffer = await workbook.xlsx.writeBuffer();
    return res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("exportSupplierReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to generate report" });
  }
};

// ─── 15E. Supplier Report Download History ────
export const getReportDownloadHistory = async (req, res) => {
  try {
    const supplierId = req.user.supplierId;
    const { default: ReportDownloadHistory } = await import("../models/reportDownloadHistory.js");
    const history = await ReportDownloadHistory.findAll({
      where: { supplier_id: supplierId },
      order: [["downloaded_at", "DESC"]],
      limit: 50,
    });
    return res.json({ success: true, data: history });
  } catch (error) {
    console.error("getReportDownloadHistory error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch download history" });
  }
};

export const getDropshipperOwnReport = async (req, res) => {
  try {
    const dropshipperId = req.user.userId;
    const { start_date, end_date } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    conditions.push(`dropshipper_id = :dropshipper_id`);
    replacements.dropshipper_id = dropshipperId;

    const whereClause = buildWhereClause(conditions);

    const [orderStats, revenueStats] = await Promise.all([
      sequelize.query(
        `SELECT
          COUNT(*) AS total_orders,
          COUNT(*) FILTER (WHERE status = 'Delivered') AS delivered,
          COUNT(*) FILTER (WHERE status = 'Pending') AS pending,
          COUNT(*) FILTER (WHERE status = 'Dispatched' OR status = 'In_Transit') AS in_transit,
          COUNT(*) FILTER (WHERE status = 'Cancelled') AS cancelled,
          COUNT(*) FILTER (WHERE status = 'Refunded') AS refunded
        FROM shopify_orders ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),

      sequelize.query(
        `SELECT
          COALESCE(SUM(total_price), 0) AS total_revenue,
          COALESCE(SUM(platform_margin), 0) AS total_margin,
          COALESCE(SUM(shipping_charges), 0) AS total_shipping,
          COALESCE(AVG(total_price), 0) AS avg_order_value
        FROM shopify_orders ${whereClause}`,
        { replacements, type: QueryTypes.SELECT }
      ),
    ]);

    let returnStats = [{ total_returns: 0, total_refund: 0, pending_returns: 0 }];
    try {
      returnStats = await sequelize.query(
        `SELECT
          COUNT(*) AS total_returns,
          COALESCE(SUM(refund_amount), 0) AS total_refund,
          COUNT(*) FILTER (WHERE status = 'requested') AS pending_returns
        FROM return_orders ${whereClause.replace(/supplier_id/g, 'dropshipper_id')}`,
        { replacements: { ...replacements, dropshipper_id: replacements.dropshipper_id }, type: QueryTypes.SELECT }
      );
    } catch (_) { /* table may not exist yet */ }

    return res.status(200).json({
      success: true,
      data: {
        orders: orderStats[0],
        revenue: revenueStats[0],
        returns: returnStats[0],
      },
    });
  } catch (error) {
    console.error("getDropshipperOwnReport error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch report" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  17. DROPSHIPPER SALES TIME SERIES (scoped)
// ═══════════════════════════════════════════════════════════════
export const getDropshipperSalesTimeSeries = async (req, res) => {
  try {
    const dropshipperId = req.user.userId;
    const { start_date, end_date, group_by = "day" } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    conditions.push(`dropshipper_id = :dropshipper_id`);
    replacements.dropshipper_id = dropshipperId;

    const whereClause = buildWhereClause(conditions);

    const groupExpr =
      group_by === "month"
        ? `TO_CHAR(created_at, 'YYYY-MM')`
        : group_by === "week"
          ? `TO_CHAR(DATE_TRUNC('week', created_at), 'YYYY-MM-DD')`
          : `TO_CHAR(created_at, 'YYYY-MM-DD')`;

    const data = await sequelize.query(
      `SELECT
        ${groupExpr} AS period,
        COUNT(*) AS total_orders,
        COUNT(*) FILTER (WHERE status = 'Delivered') AS delivered,
        COUNT(*) FILTER (WHERE status = 'Cancelled') AS cancelled,
        COALESCE(SUM(total_price), 0) AS revenue,
        COALESCE(SUM(platform_margin), 0) AS margin,
        COALESCE(SUM(shipping_charges), 0) AS shipping
      FROM shopify_orders
      ${whereClause}
      GROUP BY period
      ORDER BY period ASC`,
      { replacements, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("getDropshipperSalesTimeSeries error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch sales data" });
  }
};

// ═══════════════════════════════════════════════════════════════
//  18. DROPSHIPPER TOP PRODUCTS (scoped)
// ═══════════════════════════════════════════════════════════════
export const getDropshipperTopProducts = async (req, res) => {
  try {
    const dropshipperId = req.user.userId;
    const { start_date, end_date, limit = 20 } = req.query;
    const { conditions, replacements } = buildDateRange(start_date, end_date);

    conditions.push(`o.dropshipper_id = :dropshipper_id`);
    replacements.dropshipper_id = dropshipperId;
    replacements.limit = Number(limit);

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ").replace(/created_at/g, "o.created_at")}` : "";

    const data = await sequelize.query(
      `SELECT
        i.product_id,
        i.title AS product_title,
        i.sku,
        SUM(i.quantity) AS total_qty_sold,
        COALESCE(SUM(i.price * i.quantity), 0) AS total_revenue,
        COUNT(DISTINCT o.order_id) AS order_count
      FROM shopify_order_items i
      JOIN shopify_orders o ON o.order_id = i.order_id
      ${whereClause}
      GROUP BY i.product_id, i.title, i.sku
      ORDER BY total_revenue DESC
      LIMIT :limit`,
      { replacements, type: QueryTypes.SELECT }
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("getDropshipperTopProducts error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch top products" });
  }
};
