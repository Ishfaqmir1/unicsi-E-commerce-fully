import nodemailer from "nodemailer";
import { Supplier } from "../models/suppliers.js";
import { User } from "../models/User.js";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  family: 4,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  dnsOptions: { family: 4 },
});

const buildFromAddress = () => {
  if (process.env.SMTP_FROM) {
    return process.env.SMTP_FROM;
  }
  if (process.env.SMTP_USER) {
    return `"Unicsi Verification" <${process.env.SMTP_USER}>`;
  }
  return undefined;
};

async function sendEmail({ to, subject, html }) {
  if (!process.env.SMTP_USER) {
    console.warn("SMTP not configured, skipping email to:", to);
    return;
  }
  return transporter.sendMail({
    from: buildFromAddress(),
    to,
    subject,
    html,
  });
}

const escapeHtml = (value = "") =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export async function notifySupplier(order, supplier) {
  const items = order.items_json || order.items || [];
  const addr = order.shipping_address || order.shippingAddress || {};

  await sendEmail({
    to:      supplier.email,
    subject: `New Order #${order.shopify_order_number} requires your action`,
    html: `
      <h2>New Order Received</h2>
      <p><strong>Order:</strong> ${order.shopify_order_name}</p>
      <p><strong>Items:</strong></p>
      <ul>
        ${items.map(i => `
          <li>${i.title} × ${i.quantity} — SKU: ${i.sku || i.supplierSku}</li>
        `).join("")}
      </ul>
      <p><strong>Ship to:</strong><br/>
        ${addr.first_name || ""} ${addr.last_name || ""}<br/>
        ${addr.address1 || ""}<br/>
        ${addr.city || ""}, ${addr.province || ""} ${addr.zip || ""}<br/>
        ${addr.country || ""}
      </p>
      <a href="${process.env.SUPPLIER_DASHBOARD_URL || ""}/orders/${order.order_id}">
        View & Confirm Order
      </a>
    `,
  });
}

export async function notifyDropshipper(order, dropshipper) {
  await sendEmail({
    to:      dropshipper.email,
    subject: `Order #${order.shopify_order_number} sent to supplier`,
    html: `
      <h2>Order Forwarded to Supplier</h2>
      <p>Order <strong>${order.shopify_order_name}</strong> has been forwarded to the supplier.</p>
      <p>Status: <strong>Pending Supplier Confirmation</strong></p>
      <a href="${process.env.DROPSHIPPER_DASHBOARD_URL || ""}/orders/${order.order_id}">
        Track Order
      </a>
    `,
  });
}

export async function notifySupplierOrderReassignment({
  to,
  supplierName,
  orderDisplayId,
  customerName,
  reason,
  adminName,
}) {
  if (!to) return false;

  const safeSupplierName = escapeHtml(supplierName || "Supplier");
  const safeOrderDisplayId = escapeHtml(orderDisplayId || "Order");
  const safeCustomerName = escapeHtml(customerName || "Customer");
  const safeReason = escapeHtml(reason || "");
  const safeAdminName = escapeHtml(adminName || "Admin");
  const dashboardUrl = process.env.SUPPLIER_DASHBOARD_URL || "";

  const mailResult = await sendEmail({
    to,
    subject: `Order Reassigned: ${safeOrderDisplayId}`,
    html: `
      <h2>Order Reassigned To Your Account</h2>
      <p>Hello ${safeSupplierName},</p>
      <p>An order has been reassigned by ${safeAdminName}. Please arrange pickup and dispatch at the earliest.</p>
      <p><strong>Order:</strong> ${safeOrderDisplayId}</p>
      <p><strong>Customer:</strong> ${safeCustomerName}</p>
      ${
        safeReason
          ? `<p><strong>Admin Note:</strong> ${safeReason}</p>`
          : ""
      }
      ${
        dashboardUrl
          ? `<p><a href="${dashboardUrl}/orders">Open Supplier Dashboard</a></p>`
          : ""
      }
    `,
  });

  return Boolean(mailResult);
}

export async function notifySupplierPickupReminder({
  to,
  supplierName,
  orderDisplayId,
  customerName,
  reason,
  adminName,
}) {
  if (!to) return false;

  const safeSupplierName = escapeHtml(supplierName || "Supplier");
  const safeOrderDisplayId = escapeHtml(orderDisplayId || "Order");
  const safeCustomerName = escapeHtml(customerName || "Customer");
  const safeReason = escapeHtml(reason || "");
  const safeAdminName = escapeHtml(adminName || "Unicsi Team");
  const dashboardUrl = process.env.SUPPLIER_DASHBOARD_URL || "";

  const mailResult = await sendEmail({
    to,
    subject: `Urgent Pickup Reminder: ${safeOrderDisplayId}`,
    html: `
      <h2>Urgent Pickup Reminder</h2>
      <p>Hello ${safeSupplierName},</p>
      <p>${safeAdminName} has sent an urgent reminder for this pending order. Please pickup and dispatch as soon as possible.</p>
      <p><strong>Order:</strong> ${safeOrderDisplayId}</p>
      <p><strong>Customer:</strong> ${safeCustomerName}</p>
      ${
        safeReason
          ? `<p><strong>Reason:</strong> ${safeReason}</p>`
          : ""
      }
      ${
        dashboardUrl
          ? `<p><a href="${dashboardUrl}/orders">Open Supplier Dashboard</a></p>`
          : ""
      }
    `,
  });

  return Boolean(mailResult);
}

export async function notifySupplierOrderCancelledByAdmin({
  to,
  supplierName,
  orderDisplayId,
  customerName,
  reason,
  adminName,
}) {
  if (!to) return false;

  const safeSupplierName = escapeHtml(supplierName || "Supplier");
  const safeOrderDisplayId = escapeHtml(orderDisplayId || "Order");
  const safeCustomerName = escapeHtml(customerName || "Customer");
  const safeReason = escapeHtml(reason || "");
  const safeAdminName = escapeHtml(adminName || "Unicsi Team");
  const dashboardUrl = process.env.SUPPLIER_DASHBOARD_URL || "";

  const mailResult = await sendEmail({
    to,
    subject: `Order Cancelled by Unicsi Team: ${safeOrderDisplayId}`,
    html: `
      <h2>Order Cancelled</h2>
      <p>Hello ${safeSupplierName},</p>
      <p>${safeAdminName} has cancelled this order from Shopify before pickup.</p>
      <p><strong>Order:</strong> ${safeOrderDisplayId}</p>
      <p><strong>Customer:</strong> ${safeCustomerName}</p>
      ${
        safeReason
          ? `<p><strong>Reason:</strong> ${safeReason}</p>`
          : ""
      }
      ${
        dashboardUrl
          ? `<p><a href="${dashboardUrl}/orders">Open Supplier Dashboard</a></p>`
          : ""
      }
    `,
  });

  return Boolean(mailResult);
}

export async function notifyDropshipperOrderCancelledByAdmin({
  to,
  dropshipperName,
  orderDisplayId,
  reason,
  adminName,
}) {
  if (!to) return false;

  const safeDropshipperName = escapeHtml(dropshipperName || "Dropshipper");
  const safeOrderDisplayId = escapeHtml(orderDisplayId || "Order");
  const safeReason = escapeHtml(reason || "");
  const safeAdminName = escapeHtml(adminName || "Unicsi Team");
  const dashboardUrl = process.env.DROPSHIPPER_DASHBOARD_URL || "";

  const mailResult = await sendEmail({
    to,
    subject: `Order Cancelled by Unicsi Team: ${safeOrderDisplayId}`,
    html: `
      <h2>Order Cancelled</h2>
      <p>Hello ${safeDropshipperName},</p>
      <p>${safeAdminName} has cancelled this Shopify order before it reached in-transit stage.</p>
      <p><strong>Order:</strong> ${safeOrderDisplayId}</p>
      ${
        safeReason
          ? `<p><strong>Reason:</strong> ${safeReason}</p>`
          : ""
      }
      ${
        dashboardUrl
          ? `<p><a href="${dashboardUrl}/marketplace/orders">Open Dashboard</a></p>`
          : ""
      }
    `,
  });

  return Boolean(mailResult);
}

export async function notifyDropshipperKycStatus({
  to,
  name,
  status,
  rejectionReason,
}) {
  const normalizedStatus = String(status || "").trim().toLowerCase();
  const safeName = escapeHtml(name || "Dropshipper");
  const dashboardUrl = process.env.DROPSHIPPER_DASHBOARD_URL || "";

  if (!to) return;

  if (normalizedStatus === "verified") {
    await sendEmail({
      to,
      subject: "Your KYC has been verified",
      html: `
        <h2>KYC Verified</h2>
        <p>Hello ${safeName},</p>
        <p>Your KYC profile has been verified by our admin team.</p>
        <p>You can now access all KYC-enabled features in your dashboard.</p>
        ${
          dashboardUrl
            ? `<p><a href="${dashboardUrl}">Open Dashboard</a></p>`
            : ""
        }
      `,
    });
    return;
  }

  if (normalizedStatus === "rejected") {
    const safeReason = escapeHtml(rejectionReason || "Please review your submitted details and resubmit.");
    await sendEmail({
      to,
      subject: "Your KYC has been rejected",
      html: `
        <h2>KYC Rejected</h2>
        <p>Hello ${safeName},</p>
        <p>Your KYC profile has been reviewed and marked as rejected.</p>
        <p><strong>Reason:</strong> ${safeReason}</p>
        <p>Please update your profile details and submit KYC again.</p>
        ${
          dashboardUrl
            ? `<p><a href="${dashboardUrl}">Open Dashboard</a></p>`
            : ""
        }
      `,
    });
  }
}

const formatIstDateTime = (value) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
};

export async function notifyDropshipperShopifyStoreStatus({
  to,
  name,
  storeName,
  storeUrl,
  isActive,
  reason,
  changedAt,
  adminName,
}) {
  if (!to) return false;

  const safeName = escapeHtml(name || "Dropshipper");
  const safeStoreName = escapeHtml(storeName || "your Shopify store");
  const safeStoreUrl = escapeHtml(storeUrl || "");
  const hasReason = Boolean(String(reason || "").trim());
  const safeReason = escapeHtml(reason || "");
  const safeAdminName = escapeHtml(adminName || "Admin");
  const actionLabel = isActive ? "Enabled" : "Disabled";
  const dashboardUrl = process.env.DROPSHIPPER_DASHBOARD_URL || "";
  const changedAtLabel = formatIstDateTime(changedAt);

  const mailResult = await sendEmail({
    to,
    subject: `Shopify Store ${actionLabel} by Admin`,
    html: `
      <h2>Shopify Store ${actionLabel}</h2>
      <p>Hello ${safeName},</p>
      <p>Your Shopify store status has been updated by ${safeAdminName}.</p>
      <p><strong>Store:</strong> ${safeStoreName}</p>
      ${
        safeStoreUrl
          ? `<p><strong>Store URL:</strong> ${safeStoreUrl}</p>`
          : ""
      }
      <p><strong>New Status:</strong> ${actionLabel}</p>
      ${
        hasReason
          ? `<p><strong>Reason:</strong> ${safeReason}</p>`
          : ""
      }
      ${
        changedAtLabel
          ? `<p><strong>Changed At (IST):</strong> ${escapeHtml(changedAtLabel)}</p>`
          : ""
      }
      ${
        dashboardUrl
          ? `<p><a href="${dashboardUrl}">Open Dashboard</a></p>`
          : ""
      }
    `,
  });

  return Boolean(mailResult);
}

const NDR_REASON_LABELS = {
  customer_not_reachable: "Customer Not Reachable",
  address_issue: "Address Issue",
  customer_refused: "Customer Refused Delivery",
  fake_order: "Suspected Fake Order",
  delay: "Delivery Delay",
  other: "Other",
};

export async function notifyNdrToSupplier(order, reason, awb) {
  try {
    const supplier = await Supplier.findByPk(order.supplier_id, { attributes: ["email", "supplier_id"] });
    if (!supplier?.email) return;

    const orderLabel = order.shopify_order_name || order.order_id;
    const reasonLabel = NDR_REASON_LABELS[reason] || reason;
    const dashUrl = process.env.SUPPLIER_DASHBOARD_URL || "";

    await sendEmail({
      to: supplier.email,
      subject: `NDR Alert – Order #${escapeHtml(String(orderLabel))} requires action`,
      html: `
        <h2>Non-Delivery Report (NDR)</h2>
        <p>An NDR has been raised for one of your orders.</p>
        <table style="border-collapse:collapse;margin:12px 0">
          <tr><td style="padding:4px 12px 4px 0"><strong>Order:</strong></td><td>${escapeHtml(String(orderLabel))}</td></tr>
          <tr><td style="padding:4px 12px 4px 0"><strong>AWB:</strong></td><td>${escapeHtml(awb || "N/A")}</td></tr>
          <tr><td style="padding:4px 12px 4px 0"><strong>Reason:</strong></td><td>${escapeHtml(reasonLabel)}</td></tr>
        </table>
        <p>Please take action within <strong>24 hours</strong> to avoid automatic RTO.</p>
        ${dashUrl ? `<p><a href="${dashUrl}/orders/${order.order_id}">View Order</a></p>` : ""}
      `,
    });
  } catch (err) {
    console.error("notifyNdrToSupplier error:", err.message);
  }
}

export async function notifyNdrToDropshipper(order, reason, awb) {
  try {
    const dropshipper = await User.findByPk(order.dropshipper_id, { attributes: ["email", "user_id"] });
    if (!dropshipper?.email) return;

    const orderLabel = order.shopify_order_name || order.order_id;
    const reasonLabel = NDR_REASON_LABELS[reason] || reason;
    const dashUrl = process.env.DROPSHIPPER_DASHBOARD_URL || "";

    await sendEmail({
      to: dropshipper.email,
      subject: `NDR Alert – Order #${escapeHtml(String(orderLabel))}`,
      html: `
        <h2>Non-Delivery Report (NDR)</h2>
        <p>A delivery attempt for your order was unsuccessful.</p>
        <table style="border-collapse:collapse;margin:12px 0">
          <tr><td style="padding:4px 12px 4px 0"><strong>Order:</strong></td><td>${escapeHtml(String(orderLabel))}</td></tr>
          <tr><td style="padding:4px 12px 4px 0"><strong>AWB:</strong></td><td>${escapeHtml(awb || "N/A")}</td></tr>
          <tr><td style="padding:4px 12px 4px 0"><strong>Reason:</strong></td><td>${escapeHtml(reasonLabel)}</td></tr>
        </table>
        <p>Our team is working to resolve this. A re-delivery attempt will be made if applicable.</p>
        ${dashUrl ? `<p><a href="${dashUrl}/marketplace/orders">Track Order</a></p>` : ""}
      `,
    });
  } catch (err) {
    console.error("notifyNdrToDropshipper error:", err.message);
  }
}
