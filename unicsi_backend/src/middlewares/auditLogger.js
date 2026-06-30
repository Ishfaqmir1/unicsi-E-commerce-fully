import { AdminActivityLog } from "../models/admin_activity_log.js";

// Maps route patterns to human-readable business actions
// Format: { match: fn(method, path) => bool, category, title: fn(params, body), summary: fn(params, body) }
const ACTION_MAP = [
  // ── ORDERS ──────────────────────────────────────────────
  {
    match: (m, p) => m === "PATCH" && p.includes("/orders/") && p.includes("/reassign"),
    category: "Order", title: () => "Reassigned order courier",
    summary: (params) => `Order #${params.order_id || "–"} courier updated`,
  },
  {
    match: (m, p) => m === "PATCH" && p.includes("/orders/") && p.includes("/status"),
    category: "Order", title: () => "Updated order status",
    summary: (params, body) => `Order #${params.order_id || "–"} → ${body?.status || "new status"}`,
  },
  // ── BULK ORDERS ─────────────────────────────────────────
  {
    match: (m, p) => m === "PATCH" && p.includes("/bulk-orders/") && p.includes("/verify-payment"),
    category: "Payment", title: () => "Verified bulk order payment",
    summary: (params) => `Payment verified for bulk order #${params.order_id || "–"}`,
  },
  {
    match: (m, p) => m === "PATCH" && p.includes("/bulk-orders/") && p.includes("/reject-payment"),
    category: "Payment", title: () => "Rejected bulk order payment",
    summary: (params, body) => `Payment rejected for order #${params.order_id || "–"}${body?.reason ? `: ${body.reason}` : ""}`,
  },
  {
    match: (m, p) => m === "PATCH" && p.includes("/bulk-orders/") && p.includes("/status"),
    category: "Bulk Order", title: () => "Updated bulk order status",
    summary: (params, body) => `Bulk order #${params.order_id || "–"} → ${body?.status || "updated"}`,
  },
  // ── PRODUCTS ─────────────────────────────────────────────
  {
    match: (m, p) => m === "POST" && p.includes("/products/") && p.includes("/approve"),
    category: "Product", title: () => "Approved product",
    summary: (params) => `Product #${params.product_id || "–"} approved & published`,
  },
  {
    match: (m, p) => m === "POST" && p.includes("/products/") && p.includes("/reject"),
    category: "Product", title: () => "Rejected product",
    summary: (params, body) => `Product #${params.product_id || "–"} rejected${body?.reason ? `: ${body.reason}` : ""}`,
  },
  {
    match: (m, p) => m === "DELETE" && p.includes("/products/") && p.includes("/rejected"),
    category: "Product", title: () => "Deleted rejected product",
    summary: (params) => `Rejected product #${params.product_id || "–"} permanently deleted`,
  },
  {
    match: (m, p) => m === "DELETE" && p.includes("/products/"),
    category: "Product", title: () => "Archived live product",
    summary: (params) => `Product #${params.product_id || "–"} archived`,
  },
  {
    match: (m, p) => (m === "PUT" || m === "PATCH") && p.includes("/products/") && p.includes("/status"),
    category: "Product", title: () => "Changed product status",
    summary: (params, body) => `Product #${params.product_id || "–"} status → ${body?.status || "updated"}`,
  },
  {
    match: (m, p) => m === "PUT" && p.includes("/products/update-product"),
    category: "Product", title: () => "Updated product details",
    summary: (_p, body) => `Product "${body?.title || "–"}" details updated`,
  },
  // ── SUPPLIERS ────────────────────────────────────────────
  {
    match: (m, p) => m === "POST" && p.includes("/supplier-verify"),
    category: "Supplier", title: () => "Verified supplier KYC",
    summary: (_p, body) => `Supplier #${body?.supplier_id || "–"} KYC approved`,
  },
  {
    match: (m, p) => m === "POST" && p.includes("/supplier/kyc/reject"),
    category: "Supplier", title: () => "Rejected supplier KYC",
    summary: (_p, body) => `Supplier #${body?.supplier_id || "–"} KYC rejected`,
  },
  {
    match: (m, p) => m === "PATCH" && p.includes("/suppliers/") && p.includes("/block"),
    category: "Supplier", title: () => "Blocked supplier",
    summary: (params) => `Supplier #${params.supplier_id || "–"} blocked`,
  },
  {
    match: (m, p) => m === "DELETE" && p.includes("/suppliers/"),
    category: "Supplier", title: () => "Deleted supplier",
    summary: (params) => `Supplier #${params.supplier_id || "–"} removed`,
  },
  // ── DROPSHIPPERS ─────────────────────────────────────────
  {
    match: (m, p) => m === "POST" && p.includes("/dropshipper/kyc/verify"),
    category: "Dropshipper", title: () => "Verified dropshipper KYC",
    summary: (_p, body) => `Dropshipper KYC approved`,
  },
  {
    match: (m, p) => m === "POST" && p.includes("/dropshipper/kyc/reject"),
    category: "Dropshipper", title: () => "Rejected dropshipper KYC",
    summary: (_p, body) => `Dropshipper KYC rejected`,
  },
  {
    match: (m, p) => m === "PATCH" && p.includes("/resellers/") && p.includes("/status"),
    category: "Dropshipper", title: () => "Updated dropshipper status",
    summary: (params, body) => `Dropshipper #${params.reseller_id || "–"} → ${body?.status || "updated"}`,
  },
  // ── PAYOUTS ──────────────────────────────────────────────
  {
    match: (m, p) => m === "POST" && p.includes("/payouts/settlements"),
    category: "Payout", title: () => "Created settlement",
    summary: (_p, body) => `Settlement created${body?.amount ? ` for ₹${body.amount}` : ""}`,
  },
  {
    match: (m, p) => m === "PATCH" && p.includes("/payouts/settlements/") && p.includes("/process"),
    category: "Payout", title: () => "Processed settlement",
    summary: (params) => `Settlement #${params.id || "–"} processed`,
  },
  {
    match: (m, p) => m === "POST" && p.includes("/payouts/cod-remit"),
    category: "Payout", title: () => "Marked COD as remitted",
    summary: () => `COD amount marked as remitted`,
  },
  // ── TEAM & ROLES ─────────────────────────────────────────
  {
    match: (m, p) => m === "POST" && p.includes("/access/roles"),
    category: "Team", title: () => "Created admin role",
    summary: (_p, body) => `Role "${body?.name || "–"}" created`,
  },
  {
    match: (m, p) => m === "PATCH" && p.includes("/access/roles/"),
    category: "Team", title: () => "Updated admin role",
    summary: (_p, body) => `Role "${body?.name || "–"}" permissions updated`,
  },
  {
    match: (m, p) => m === "DELETE" && p.includes("/access/roles/"),
    category: "Team", title: () => "Deleted admin role",
    summary: (params) => `Role #${params.role_id || "–"} deleted`,
  },
  {
    match: (m, p) => m === "POST" && p.includes("/access/members"),
    category: "Team", title: () => "Added team member",
    summary: (_p, body) => `New admin "${body?.name || body?.email || "–"}" added`,
  },
  {
    match: (m, p) => m === "DELETE" && p.includes("/access/members/"),
    category: "Team", title: () => "Removed team member",
    summary: (params) => `Team member #${params.user_id || "–"} removed`,
  },
  // ── SUPPORT TICKETS ──────────────────────────────────────
  {
    match: (m, p) => m === "PATCH" && p.includes("/support/tickets/"),
    category: "Support", title: () => "Updated support ticket",
    summary: (params, body) => `Ticket #${params.ticket_id || "–"} → ${body?.status || "updated"}`,
  },
  // ── CATEGORIES ───────────────────────────────────────────
  {
    match: (m, p) => m === "POST" && p.includes("/categories"),
    category: "Product", title: () => "Created product category",
    summary: (_p, body) => `Category "${body?.name || "–"}" created`,
  },
  {
    match: (m, p) => m === "PUT" && p.includes("/categories/"),
    category: "Product", title: () => "Updated product category",
    summary: (_p, body) => `Category "${body?.name || "–"}" updated`,
  },
  {
    match: (m, p) => m === "DELETE" && p.includes("/categories/"),
    category: "Product", title: () => "Deleted product category",
    summary: () => `Product category deleted`,
  },
  // ── SETTINGS / CONFIG ─────────────────────────────────────
  {
    match: (m, p) => (m === "PUT" || m === "POST") && p.includes("/payment-config"),
    category: "Settings", title: () => "Updated payment config",
    summary: () => `Platform payment configuration updated`,
  },
  {
    match: (m, p) => (m === "PUT" || m === "POST") && p.includes("/config/bulk-order"),
    category: "Settings", title: () => "Updated bulk order config",
    summary: () => `Bulk order configuration updated`,
  },
  {
    match: (m, p) => (m === "PUT" || m === "POST") && p.includes("/platform-collection-account"),
    category: "Settings", title: () => "Updated collection account",
    summary: () => `Platform collection account details updated`,
  },
];

function resolveAction(method, path, params, body) {
  const rule = ACTION_MAP.find((r) => r.match(method, path));
  if (rule) {
    return {
      category: rule.category,
      action_type: rule.title(params, body),
      summary: rule.summary(params, body),
    };
  }

  // Fallback: still readable but generic
  const resource = path.replace(/\/api\/v1\/admin\//, "").split("/")[0];
  const verbMap = { POST: "Created", PUT: "Updated", PATCH: "Modified", DELETE: "Deleted" };
  const verb = verbMap[method] || method;
  return {
    category: resource.charAt(0).toUpperCase() + resource.slice(1),
    action_type: `${verb} ${resource}`,
    summary: null,
  };
}

export const auditLogger = async (req, res, next) => {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();

  res.on("finish", async () => {
    try {
      if (!req.user?.userId) return;

      const { category, action_type, summary } = resolveAction(
        req.method,
        req.originalUrl,
        req.params || {},
        req.body || {}
      );

      await AdminActivityLog.create({
        actor_id: req.user.userId,
        action_type,
        target_type: category,
        target_id:
          req.params?.order_id ||
          req.params?.product_id ||
          req.params?.supplier_id ||
          req.params?.user_id ||
          req.params?.role_id ||
          req.params?.ticket_id ||
          req.params?.id ||
          null,
        reason: req.body?.reason || null,
        ip_address: req.ip || req.headers["x-forwarded-for"],
        result: res.statusCode >= 200 && res.statusCode < 300 ? "SUCCESS" : "FAILED",
        metadata: {
          summary,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
        },
      });
    } catch (error) {
      console.error("Audit log error:", error);
    }
  });

  next();
};

export default auditLogger;
