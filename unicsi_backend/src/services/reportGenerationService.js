import ExcelJS from "exceljs";
import sequelize from "../config/database.js";
import { QueryTypes } from "sequelize";

// ─── Helper: parse shipping/billing address JSONB ────────────
function parseAddress(addr) {
  if (!addr) return {};
  const parsed = typeof addr === "string" ? JSON.parse(addr) : addr;
  return {
    city: parsed.city || "",
    state: parsed.province || parsed.state || "",
    pincode: parsed.zip || parsed.pincode || "",
    country: parsed.country || "",
    address1: parsed.address1 || "",
    address2: parsed.address2 || "",
    name: [parsed.first_name, parsed.last_name].filter(Boolean).join(" ") || parsed.name || "",
  };
}

// ─── Helper: parse items_json from order ─────────────────────
function parseItemsJson(itemsJson) {
  if (!itemsJson) return [];
  const parsed = typeof itemsJson === "string" ? JSON.parse(itemsJson) : itemsJson;
  return Array.isArray(parsed) ? parsed : [];
}

// ─── Helper: determine IGST vs CGST/SGST based on state ─────
function isInterState(supplierState, customerState) {
  if (!supplierState || !customerState) return true;
  return supplierState.toLowerCase().trim() !== customerState.toLowerCase().trim();
}

// ─── Helper: build WHERE clause ──────────────────────────────
function buildConditions(supplierId, startDate, endDate) {
  const conditions = [`o.supplier_id = :supplier_id`, `o.dropshipper_order_status != 'Pending'`];
  const replacements = { supplier_id: supplierId };
  if (startDate) {
    conditions.push(`o.created_at >= :start_date`);
    replacements.start_date = startDate;
  }
  if (endDate) {
    conditions.push(`o.created_at <= :end_date`);
    replacements.end_date = endDate + " 23:59:59";
  }
  return { whereClause: `WHERE ${conditions.join(" AND ")}`, replacements };
}

// ─── Helper: fetch supplier state ────────────────────────────
async function fetchSupplierState(supplierId) {
  try {
    const [info] = await sequelize.query(
      `SELECT sa.state FROM supplier_addresses sa WHERE sa.supplier_id = :supplier_id LIMIT 1`,
      { replacements: { supplier_id: supplierId }, type: QueryTypes.SELECT }
    );
    return info?.state || "";
  } catch (_) {
    return "";
  }
}

// ─── Style helpers ───────────────────────────────────────────
function styleGroupHeader(row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0097B2" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });
}

function styleColumnHeader(row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: "FF111111" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0F4F7" } };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF333333" } },
      bottom: { style: "thin", color: { argb: "FF333333" } },
    };
  });
}

function autoFitColumns(sheet) {
  sheet.columns.forEach((column) => {
    let maxLen = 12;
    column.eachCell({ includeEmpty: false }, (cell) => {
      const len = String(cell.value || "").length;
      if (len > maxLen) maxLen = Math.min(len, 40);
    });
    column.width = maxLen + 2;
  });
}

// ═══════════════════════════════════════════════════════════════
//  SALES REPORT — 45 columns matching Shop101
// ═══════════════════════════════════════════════════════════════
async function generateSalesReport(supplierId, startDate, endDate) {
  const { whereClause, replacements } = buildConditions(supplierId, startDate, endDate);
  const supplierState = await fetchSupplierState(supplierId);

  const data = await sequelize.query(
    `SELECT
      o.order_id, o.shopify_order_id, o.shopify_order_name,
      o.status, o.dropshipper_order_status,
      o.payment_method, o.total_price, o.cost_price,
      o.platform_margin, o.supplier_payout, o.shipping_charges,
      o.awb_code, o.tracking_carrier,
      o.shipping_address, o.billing_address,
      o.items_json,
      o.cancellation_reason, o.cancelled_by, o.cancelled_at,
      o.created_at, o.updated_at,
      u.name AS dropshipper_name
    FROM shopify_orders o
    LEFT JOIN "Users" u ON u.user_id = o.dropshipper_id
    ${whereClause}
    ORDER BY o.created_at DESC`,
    { replacements, type: QueryTypes.SELECT }
  );

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sales Report");

  // Row 1: Group headers
  const groupRow = sheet.addRow([
    "Order Details", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "",
    "Revenue Details", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "",
    "Shipment Details", "", "", "", "", "", "", "", "", "", "", "",
  ]);
  styleGroupHeader(groupRow);

  // Row 2: Column headers (45 columns)
  const headers = [
    "Order Id", "Suborder Id", "Order Date", "Order status", "Payment Mode",
    "HSN Number", "SKU", "Product Name", "Product Quantity",
    "Cancellation Reason", "Cancelled By",
    "Reseller Name", "Reseller State", "Reseller City", "Reseller Pincode", "Reseller GSTIN",
    "Wholesale price (Listed Price including Product GST)",
    "Shipping Charge",
    "Sales Amount (Wholesale Price + Shipping Charge)",
    "Product GST",
    "Sales Amount Excluding Product GST",
    "Commission %",
    "Shop101 commission to be deducted on Listed Price (excluding commision GST)",
    "IGST on Shipping", "CGST & SGST on Shipping",
    "IGST on Commission", "CGST & SGST on Commission",
    "TCS (IGST)", "TCS (CGST & SGST )", "TDS",
    "Net Amount",
    "Payment Date", "Transaction Id",
    "Forward Shipping AWB", "Forward Shipping Courier Partner",
    "Reverse Shipping AWB", "Reverse Shipping Courier Partner",
    "Cancelled Date", "Picked Up Date", "Approved Date", "Delivered Date", "Returned Date",
    "CGST", "IGST", "SGST",
  ];
  styleColumnHeader(sheet.addRow(headers));

  // Row 3: Formula descriptions
  const formulaRow = sheet.addRow([
    "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "",
    "(A)", "(B)", "(C)=(A+B)", "", "(D)", "",
    "(E) = (Comm% * A)",
    "(F) = 18% of (B)", "(G) = 18% of (B)",
    "(H) = 18% of (E)", "(I) = 18% of (E)",
    "(J) = 0.5% of (D)", "(K) = 0.5% of (D)", "(L) = 0.1% of (D)",
    "( A - E - F/G - H/I - J/K - L)",
    "", "", "", "", "", "", "", "", "", "", "", "", "", "",
  ]);
  formulaRow.eachCell((cell) => {
    cell.font = { size: 9, italic: true, color: { argb: "FF666666" } };
  });

  // Data rows — one row per item in items_json
  for (const row of data) {
    const shippingAddr = parseAddress(row.shipping_address);
    const interState = isInterState(supplierState, shippingAddr.state);
    const items = parseItemsJson(row.items_json);
    const shippingCharge = Number(row.shipping_charges) || 0;
    const platformMargin = Number(row.platform_margin) || 0;

    // If no items, still emit one row with order-level data
    const itemList = items.length > 0 ? items : [{}];

    for (const item of itemList) {
      const wholesalePrice = Number(item.price) * (Number(item.quantity) || 1) || Number(row.total_price) || 0;
      const salesAmount = wholesalePrice + shippingCharge;
      const gstRate = 0.18; // default 18% GST
      const gstPct = gstRate * 100;
      const salesExclGst = parseFloat((wholesalePrice / (1 + gstRate)).toFixed(2));
      const commissionPct = wholesalePrice > 0
        ? parseFloat((platformMargin / wholesalePrice * 100).toFixed(2))
        : 0;
      const commissionAmt = platformMargin;

      // GST on shipping (18%)
      const gstOnShipping = parseFloat((shippingCharge * 18 / 118).toFixed(2));
      const igstOnShipping = interState ? gstOnShipping : 0;
      const cgstSgstOnShipping = interState ? 0 : gstOnShipping;

      // GST on commission (18%)
      const gstOnCommission = parseFloat((commissionAmt * 18 / 100).toFixed(2));
      const igstOnCommission = interState ? gstOnCommission : 0;
      const cgstSgstOnCommission = interState ? 0 : gstOnCommission;

      // TCS (0.5% of taxable value)
      const tcsTotal = parseFloat((salesExclGst * 0.5 / 100).toFixed(2));
      const tcsIgst = interState ? tcsTotal : 0;
      const tcsCgstSgst = interState ? 0 : tcsTotal;

      // TDS (0.1% of taxable value)
      const tds = parseFloat((salesExclGst * 0.1 / 100).toFixed(2));

      // Net Amount
      const shippingGstDed = interState ? igstOnShipping : cgstSgstOnShipping;
      const commGstDed = interState ? igstOnCommission : cgstSgstOnCommission;
      const tcsDed = interState ? tcsIgst : tcsCgstSgst;
      const netAmount = parseFloat(
        (wholesalePrice - commissionAmt - shippingGstDed - commGstDed - tcsDed - tds).toFixed(2)
      );

      // Product GST split
      const productGstAmt = wholesalePrice - salesExclGst;
      const cgst = interState ? 0 : parseFloat((productGstAmt / 2).toFixed(2));
      const igst = interState ? parseFloat(productGstAmt.toFixed(2)) : 0;
      const sgst = interState ? 0 : parseFloat((productGstAmt / 2).toFixed(2));

      sheet.addRow([
        row.shopify_order_name || row.order_id,
        row.shopify_order_id || "",
        row.created_at ? new Date(row.created_at).toLocaleDateString("en-IN") : "",
        row.dropshipper_order_status || row.status,
        row.payment_method || "",
        "", // HSN Number
        item.sku || "",
        item.title || "",
        item.quantity || 0,
        row.cancellation_reason || "",
        row.cancelled_by || "",
        row.dropshipper_name || "",
        shippingAddr.state,
        shippingAddr.city,
        shippingAddr.pincode,
        "", // Reseller GSTIN
        wholesalePrice,
        shippingCharge,
        salesAmount,
        gstPct,
        salesExclGst,
        commissionPct,
        commissionAmt,
        igstOnShipping,
        cgstSgstOnShipping,
        igstOnCommission,
        cgstSgstOnCommission,
        tcsIgst,
        tcsCgstSgst,
        tds,
        netAmount,
        "", // Payment Date
        "", // Transaction Id
        row.awb_code || "",
        row.tracking_carrier || "",
        "", // Reverse AWB
        "", // Reverse Courier
        row.cancelled_at ? new Date(row.cancelled_at).toLocaleDateString("en-IN") : "",
        "", // Picked Up Date
        "", // Approved Date
        "", // Delivered Date
        "", // Returned Date
        cgst,
        igst,
        sgst,
      ]);
    }
  }

  autoFitColumns(sheet);
  return workbook;
}

// ═══════════════════════════════════════════════════════════════
//  GST REPORT — 33 columns matching Shop101
// ═══════════════════════════════════════════════════════════════
async function generateGstReport(supplierId, startDate, endDate) {
  const { whereClause, replacements } = buildConditions(supplierId, startDate, endDate);
  const supplierState = await fetchSupplierState(supplierId);

  let platformGstin = "";
  try {
    const [setting] = await sequelize.query(
      `SELECT value FROM platform_settings WHERE key = 'PLATFORM_GSTIN' LIMIT 1`,
      { type: QueryTypes.SELECT }
    );
    platformGstin = setting?.value || "";
  } catch (_) {}

  const data = await sequelize.query(
    `SELECT
      o.order_id, o.shopify_order_id, o.shopify_order_name,
      o.status, o.dropshipper_order_status,
      o.total_price, o.cost_price,
      o.shipping_address, o.billing_address,
      o.items_json,
      o.customer_first_name, o.customer_last_name,
      o.created_at,
      u.name AS dropshipper_name
    FROM shopify_orders o
    LEFT JOIN "Users" u ON u.user_id = o.dropshipper_id
    ${whereClause}
    ORDER BY o.created_at DESC`,
    { replacements, type: QueryTypes.SELECT }
  );

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("GST Report");

  const headers = [
    "Order Id", "Suborder Id", "Suborder Status", "Order Date",
    "GST Invoice Number", "GST Invoice Date", "HSN", "Product GST",
    "SKU", "Product Name", "Product Quantity",
    "Place of Supply", "GST Invoice Type",
    "TCS", "Taxable Value of Invoice",
    "CGST", "IGST", "SGST", "GST Invoice Amount",
    "GSTIN Flag", "Reseller GSTIN", "Reseller Name",
    "Bill to State", "Bill to Address", "Bill to Pincode", "Bill to name",
    "Ship to Name", "Ship to State", "Ship to Address", "Ship to Pincode",
    "Ecommerce GSTIN", "IRN", "GST Returns Subsheet",
  ];
  styleColumnHeader(sheet.addRow(headers));

  for (const row of data) {
    const shippingAddr = parseAddress(row.shipping_address);
    const billingAddr = parseAddress(row.billing_address);
    const interState = isInterState(supplierState, shippingAddr.state);
    const items = parseItemsJson(row.items_json);

    const isReturned = ["Cancelled", "Refunded", "returntoseller", "returndelivered"]
      .includes(row.dropshipper_order_status) || ["Cancelled", "Refunded"].includes(row.status);
    const invoiceType = isReturned ? "CN" : "INV";
    const gstSubsheet = interState ? "B2B" : "B2CS";

    const itemList = items.length > 0 ? items : [{}];

    for (const item of itemList) {
      const itemPrice = Number(item.price) * (Number(item.quantity) || 1) || Number(row.total_price) || 0;
      const gstRate = 0.18;
      const gstPct = gstRate * 100;
      const taxableValue = parseFloat((itemPrice / (1 + gstRate)).toFixed(2));
      const gstAmt = itemPrice - taxableValue;

      const tcs = parseFloat((taxableValue * 0.5 / 100).toFixed(2));
      const cgst = interState ? 0 : parseFloat((gstAmt / 2).toFixed(2));
      const igst = interState ? parseFloat(gstAmt.toFixed(2)) : 0;
      const sgst = interState ? 0 : parseFloat((gstAmt / 2).toFixed(2));
      const invoiceAmount = parseFloat((taxableValue + cgst + igst + sgst).toFixed(2));

      sheet.addRow([
        row.shopify_order_name || row.order_id,
        row.shopify_order_id || "",
        row.dropshipper_order_status || row.status,
        row.created_at ? new Date(row.created_at).toLocaleDateString("en-IN") : "",
        "", // GST Invoice Number
        row.created_at ? new Date(row.created_at).toLocaleDateString("en-IN") : "",
        "", // HSN
        gstPct,
        item.sku || "",
        item.title || "",
        item.quantity || 0,
        shippingAddr.state || "",
        invoiceType,
        tcs,
        taxableValue,
        cgst, igst, sgst,
        invoiceAmount,
        "", // GSTIN Flag
        "", // Reseller GSTIN
        row.dropshipper_name || "",
        billingAddr.state || shippingAddr.state || "",
        billingAddr.address1 || shippingAddr.address1 || "",
        billingAddr.pincode || shippingAddr.pincode || "",
        billingAddr.name || shippingAddr.name || "",
        shippingAddr.name || `${row.customer_first_name || ""} ${row.customer_last_name || ""}`.trim(),
        shippingAddr.state || "",
        shippingAddr.address1 || "",
        shippingAddr.pincode || "",
        platformGstin,
        "", // IRN
        gstSubsheet,
      ]);
    }
  }

  autoFitColumns(sheet);
  return workbook;
}

// ═══════════════════════════════════════════════════════════════
//  AGGREGATED REPORT — 5 columns matching Shop101
// ═══════════════════════════════════════════════════════════════
async function generateAggregatedReport(supplierId, startDate, endDate) {
  const { whereClause, replacements } = buildConditions(supplierId, startDate, endDate);

  const data = await sequelize.query(
    `SELECT
      o.order_id, o.items_json, o.status, o.dropshipper_order_status
    FROM shopify_orders o
    ${whereClause}
    ORDER BY o.created_at DESC`,
    { replacements, type: QueryTypes.SELECT }
  );

  // Aggregate by product+variant+sku
  const agg = {};
  for (const row of data) {
    const items = parseItemsJson(row.items_json);
    for (const item of items) {
      const key = `${item.title || ""}||${item.variantTitle || ""}||${item.sku || ""}`;
      if (!agg[key]) {
        agg[key] = { title: item.title || "", variant: item.variantTitle || "", sku: item.sku || "", qty: 0, delivered: 0, inProgress: 0, cancelled: 0 };
      }
      const qty = Number(item.quantity) || 1;
      agg[key].qty += qty;
      const st = row.dropshipper_order_status || row.status || "";
      if (st === "Delivered") agg[key].delivered += qty;
      else if (["Cancelled", "Refunded", "returntoseller", "returndelivered"].includes(st)) agg[key].cancelled += qty;
      else agg[key].inProgress += qty;
    }
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Aggregated Report");

  styleColumnHeader(sheet.addRow(["Product Details", "Variants", "SKU ID", "Quantity", "SLA Status"]));

  const sorted = Object.values(agg).sort((a, b) => b.qty - a.qty);
  for (const r of sorted) {
    const sla = r.qty > 0 ? `${r.delivered}/${r.qty} Delivered` : "No Orders";
    sheet.addRow([r.title, r.variant, r.sku, r.qty, sla]);
  }

  autoFitColumns(sheet);
  return workbook;
}

// ═══════════════════════════════════════════════════════════════
//  PUBLIC: generate report by type
// ═══════════════════════════════════════════════════════════════
export async function generateReport(reportType, supplierId, startDate, endDate) {
  switch (reportType) {
    case "sales":
      return generateSalesReport(supplierId, startDate, endDate);
    case "gst":
      return generateGstReport(supplierId, startDate, endDate);
    case "aggregated":
      return generateAggregatedReport(supplierId, startDate, endDate);
    default:
      throw new Error(`Unknown report type: ${reportType}`);
  }
}
