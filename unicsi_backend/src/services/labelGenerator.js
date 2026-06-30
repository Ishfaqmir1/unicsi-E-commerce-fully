import PDFDocument from "pdfkit";
import bwipjs from "bwip-js";

/**

 *
 * @param {Object} order   - ShopifyOrder instance (with items array attached as order.items)
 * @param {Object} supplier - Supplier instance
 * @returns {Buffer}
 */
export async function generateShippingLabelPDF(order, supplier) {

  const awbText = order.awb_code || order.tracking_number || "";
  const invoiceText =
    order.shopify_order_name || order.shopify_order_id || order.order_id || "";
  const [trackingBarcode, invoiceBarcode] = await Promise.all([
    generateBarcode(awbText, { height: 18, scale: 3 }),
    generateBarcode(invoiceText.replace(/^#/, ""), { height: 12, scale: 2 }),
  ]);
  return buildPDF((doc) => {
    renderLabelPage(doc, order, supplier, trackingBarcode, invoiceBarcode);
  });
}

/**
 * Generate a multi-order shipping label PDF (multiple pages).
 * @param {Array} orders
 * @returns {Buffer}
 */
export async function generateBulkShippingLabelPDF(orders) {
  const trackingBarcodes = await Promise.all(
    orders.map(({ order }) =>
      generateBarcode(order.awb_code || order.tracking_number || "", {
        height: 18,
        scale: 3,
      }),
    ),
  );
  const invoiceBarcodes = await Promise.all(
    orders.map(({ order }) =>
      generateBarcode(
        (
          order.shopify_order_name ||
          order.shopify_order_id ||
          order.order_id ||
          ""
        ).replace(/^#/, ""),
        { height: 12, scale: 2 },
      ),
    ),
  );
  return buildPDF((doc) => {
    orders.forEach(({ order, supplier }, i) => {
      if (i > 0) doc.addPage();
      renderLabelPage(
        doc,
        order,
        supplier,
        trackingBarcodes[i],
        invoiceBarcodes[i],
      );
    });
  });
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

function buildPDF(renderFn) {
  return new Promise((resolve, reject) => {
    try {
      // 4 × 6 inches = 288 × 432 pt
      const doc = new PDFDocument({ size: [288, 432], margin: 10 });
      const chunks = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
      renderFn(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function generateBarcode(text, opts = {}) {
  if (!text) return null;
  try {
    return await bwipjs.toBuffer({
      bcid: "code128",
      text: String(text),
      scale: opts.scale || 3,
      height: opts.height || 15,
      includetext: false,
    });
  } catch {
    return null;
  }
}

/** Format number with Indian comma system (e.g. 1,49,999.00) */
function formatINR(num) {
  return (
    "Rs." +
    Number(num).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

/** Draw a thin horizontal line across the content width */
function hLine(doc, y, m, pw, weight) {
  doc
    .lineWidth(weight || 0.5)
    .moveTo(m, y)
    .lineTo(m + pw, y)
    .stroke("#000");
}

function renderLabelPage(
  doc,
  order,
  supplier,
  trackingBarcode,
  invoiceBarcode,
) {
  const m = 10; // margin
  const pw = 288 - m * 2; // printable width
  let y = m;

  // ─── Extract data ──────────────────────────────────────────────────────
  const addr = order.shipping_address || {};
  const paymentMethod = order.payment_method || "Prepaid";
  const isPaid = paymentMethod !== "COD";
  const awb = order.awb_code || order.tracking_number || "";
  const invoiceNo =
    order.shopify_order_name || order.shopify_order_id || order.order_id || "";
  const courierName = order.tracking_carrier || "";
  const weight = order.applied_weight ? `${order.applied_weight} KG` : "";
  console.log("totalPrice", order);
  const totalPrice = order.total_price || 0;
  const orderDate = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "";
  const items =
    order.items && order.items.length > 0
      ? order.items
      : order.items_json
        ? typeof order.items_json === "string"
          ? JSON.parse(order.items_json)
          : order.items_json
        : [];

  const recipientName =
    [addr.first_name, addr.last_name].filter(Boolean).join(" ") ||
    [order.customer_first_name, order.customer_last_name]
      .filter(Boolean)
      .join(" ") ||
    addr.name ||
    "";
  const addressLines = [addr.address1, addr.address2].filter(Boolean);
  const cityLine = [addr.city, addr.province || addr.state, addr.country]
    .filter(Boolean)
    .join(", ");
  const pincode = addr.zip || addr.pincode || "";

  const supplierName = supplier?.name || "Unicsi";
  const supplierPhone = supplier?.number || "";
  const supplierEmail = supplier?.email || "";

  // ─── 1. Recipient Section (Top) ────────────────────────────────────────
  doc.fontSize(9).font("Helvetica-Bold").text("To:", m, y);
  y += 11;
  doc
    .fontSize(10)
    .font("Helvetica-Bold")
    .text(recipientName, m, y, { width: pw });
  y = doc.y + 2;
  doc.fontSize(8).font("Helvetica");
  addressLines.forEach((line) => {
    doc.text(line, m, y, { width: pw });
    y = doc.y + 1;
  });
  if (cityLine) {
    doc.text(cityLine, m, y, { width: pw });
    y = doc.y + 1;
  }
  if (pincode) {
    doc.font("Helvetica-Bold").text(`PIN: ${pincode}`, m, y);
    y = doc.y + 1;
  }
  y += 4;
  hLine(doc, y, m, pw, 1);
  y += 5;

  // ─── 2. Order Info ─────────────────────────────────────────────────────
  const col2x = m + pw * 0.5;
  doc.fontSize(7).font("Helvetica");
  doc
    .text("Order Date:", m, y)
    .font("Helvetica-Bold")
    .text(orderDate, m + 52, y);
  doc
    .font("Helvetica")
    .text("Invoice No:", col2x, y)
    .font("Helvetica-Bold")
    .text(invoiceNo, col2x + 48, y);
  y += 10;
  doc.font("Helvetica").text("Payment:", m, y);
  doc.font("Helvetica-Bold").text(isPaid ? "PREPAID" : "COD", m + 40, y);
  doc.font("Helvetica").text("Amount:", col2x, y);
  doc.font("Helvetica-Bold").text(formatINR(totalPrice), col2x + 35, y);
  y += 10;
  doc
    .font("Helvetica")
    .text("Invoice:", m, y)
    .font("Helvetica-Bold")
    .text(invoiceNo, m + 36, y);
  y += 6;
  hLine(doc, y, m, pw, 0.5);
  y += 5;

  // ─── 3. Barcode Section — Tracking ID (large, centered) ───────────────
  if (trackingBarcode) {
    const bw = pw - 20;
    const bh = 45;
    doc.image(trackingBarcode, m + 10, y, { width: bw, height: bh });
    y += bh + 3;
  } else {
    y += 48;
  }
  doc
    .fontSize(9)
    .font("Helvetica-Bold")
    .text(awb, m, y, { width: pw, align: "center", characterSpacing: 1.5 });
  y = doc.y + 4;

  // Barcode — Invoice Number (smaller)
  if (invoiceBarcode) {
    const bw2 = pw * 0.6;
    const bh2 = 28;
    doc.image(invoiceBarcode, m + (pw - bw2) / 2, y, {
      width: bw2,
      height: bh2,
    });
    y += bh2 + 2;
  } else {
    y += 30;
  }
  doc
    .fontSize(7)
    .font("Helvetica")
    .text(invoiceNo, m, y, { width: pw, align: "center" });
  y = doc.y + 4;
  hLine(doc, y, m, pw, 1);
  y += 5;

  // ─── 4. Shipping Info ──────────────────────────────────────────────────
  doc.fontSize(7).font("Helvetica");
  if (courierName) {
    doc
      .text("Courier:", m, y)
      .font("Helvetica-Bold")
      .text(courierName.toUpperCase(), m + 36, y);
    y += 10;
  }
  doc
    .font("Helvetica")
    .text("Tracking ID:", m, y)
    .font("Helvetica-Bold")
    .text(awb, m + 50, y);
  y += 10;
  if (weight) {
    doc
      .font("Helvetica")
      .text("Weight:", m, y)
      .font("Helvetica-Bold")
      .text(weight, m + 34, y);
  }
  doc
    .font("Helvetica")
    .text("Dimensions:", col2x, y)
    .font("Helvetica-Bold")
    .text("10 x 10 x 10 cm", col2x + 48, y);
  y += 8;
  hLine(doc, y, m, pw, 0.5);
  y += 4;

  // ─── 5. Product Table ──────────────────────────────────────────────────
  const colWidths = [pw * 0.18, pw * 0.42, pw * 0.15, pw * 0.25];
  const colX = [
    m,
    m + colWidths[0],
    m + colWidths[0] + colWidths[1],
    m + colWidths[0] + colWidths[1] + colWidths[2],
  ];
  const tableW = pw;
  const rowH = 11;

  // Header
  doc.rect(m, y, tableW, rowH).stroke("#000");
  doc.fontSize(6).font("Helvetica-Bold");
  doc.text("SKU", colX[0] + 2, y + 3);
  doc.text("Item Name", colX[1] + 2, y + 3);
  doc.text("Qty", colX[2] + 2, y + 3);
  doc.text("Total Amt", colX[3] + 2, y + 3);
  // vertical lines in header
  colX.slice(1).forEach((cx) => {
    doc
      .moveTo(cx, y)
      .lineTo(cx, y + rowH)
      .stroke("#000");
  });
  y += rowH;

  // Rows
  doc.font("Helvetica").fontSize(6);
  const displayItems = items.slice(0, 5); // limit rows to fit label
  displayItems.forEach((item) => {
    const sku = item.supplier_sku || item.supplierSku || item.sku || "-";
    const name = item.title || item.name || "-";
    const qty = item.quantity || 1;
    const amt = item.price ? Number(item.price) * qty : null;

    doc.rect(m, y, tableW, rowH).stroke("#000");
    doc.text(sku, colX[0] + 2, y + 3, {
      width: colWidths[0] - 4,
      ellipsis: true,
    });
    doc.text(name, colX[1] + 2, y + 3, {
      width: colWidths[1] - 4,
      ellipsis: true,
    });
    doc.text(String(qty), colX[2] + 2, y + 3, { width: colWidths[2] - 4 });
    doc.text(amt !== null ? formatINR(amt) : "-", colX[3] + 2, y + 3, {
      width: colWidths[3] - 4,
    });
    colX.slice(1).forEach((cx) => {
      doc
        .moveTo(cx, y)
        .lineTo(cx, y + rowH)
        .stroke("#000");
    });
    y += rowH;
  });
  y += 3;

  // ─── 6. Summary — Order Total ──────────────────────────────────────────
  doc
    .fontSize(8)
    .font("Helvetica-Bold")
    .text(`Order Total: ${formatINR(totalPrice)}`, m, y, {
      width: pw,
      align: "right",
    });
  y = doc.y + 4;
  hLine(doc, y, m, pw, 0.5);
  y += 5;

  // ─── 7. Footer ─────────────────────────────────────────────────────────
  doc.fontSize(6).font("Helvetica");
  const contactParts = [];
  if (supplierPhone) contactParts.push(`Ph: ${supplierPhone}`);
  if (supplierEmail) contactParts.push(supplierEmail);
  if (contactParts.length) {
    doc.text(contactParts.join("  |  "), m, y, { width: pw });
    y = doc.y + 2;
  }
  doc
    .fontSize(5)
    .font("Helvetica")
    .text(
      "This is a computer generated document, no signature required",
      m,
      y,
      { width: pw, align: "center" },
    );

  // ─── Optional QR code placeholder ──────────────────────────────────────
  // Reserve a 30×30 box in the top-right corner for QR integration
  const qrSize = 28;
  const qrX = m + pw - qrSize;
  const qrY = m;
  doc.save();
  doc.rect(qrX, qrY, qrSize, qrSize).stroke("#999");
  doc
    .fontSize(4)
    .fillColor("#999")
    .text("QR", qrX + 9, qrY + 11);
  doc.restore();
  doc.fillColor("#000");
}
