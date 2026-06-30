export const ADMIN_PAGES = [
  { slug: "dashboard", label: "Dashboard" },
  { slug: "orders", label: "Order Management" },
  { slug: "bulk-orders", label: "Bulk Orders" },
  { slug: "products", label: "Product Management" },
  { slug: "suppliers", label: "Supplier Management" },
  { slug: "dropshippers", label: "Dropshipper Management" },
  { slug: "logistics", label: "Logistics & Courier" },
  { slug: "rto", label: "RTO & Disputes" },
  { slug: "payouts", label: "Payouts & Wallet" },
  { slug: "analytics", label: "Analytics & Reports" },
  { slug: "team", label: "Team & Roles" },
  { slug: "audit-log", label: "Audit Log" },
  { slug: "compliance", label: "Compliance & Settings" },
  { slug: "pricing", label: "Pricing & Commission" },
  { slug: "change-password", label: "Change Password" },
];

export const PAGE_KEYS = new Set(ADMIN_PAGES.map((page) => page.slug));


/**
 * normalizePages: accepts plain slugs ('orders') OR granular ('orders:read', 'orders:write').
 * Strips anything that doesn't map to a known page slug.
 */
export function normalizePages(pages = []) {
  if (!Array.isArray(pages)) return [];
  return pages.filter((p) => {
    if (typeof p !== 'string') return false;
    const slug = p.split(':')[0];
    return PAGE_KEYS.has(slug);
  });
}

/**
 * hasPageAccess: true if user has ANY access (read or write) to the page.
 * Supports both old format ('orders') and new format ('orders:read'/'orders:write').
 */
export function hasPageAccess(permissions, pageSlug) {
  if (!PAGE_KEYS.has(pageSlug)) return false;
  if (!Array.isArray(permissions)) return false;
  return permissions.some((p) => {
    if (typeof p !== 'string') return false;
    const [slug] = p.split(':');
    return slug === pageSlug;
  });
}

/**
 * hasActionAccess: checks for specific read/write access.
 * Legacy plain slug ('orders') = full access (read + write).
 * 'orders:read' = read only, 'orders:write' = write (also implies read).
 */
export function hasActionAccess(permissions, pageSlug, action = 'read') {
  if (!PAGE_KEYS.has(pageSlug)) return false;
  if (!Array.isArray(permissions)) return false;

  return permissions.some((p) => {
    if (typeof p !== 'string') return false;
    const [slug, pAction] = p.split(':');
    if (slug !== pageSlug) return false;

    // Plain slug = legacy full access
    if (!pAction) return true;

    if (action === 'write') return pAction === 'write';
    // read: granted by :read or :write
    return pAction === 'read' || pAction === 'write';
  });
}

export function getPageFromPath(path = "") {
  const cleanPath = path.replace(/^\//, "").split("/")[0];

  const directMap = {
    dashboard: "dashboard",
    orders: "orders",
    "bulk-orders": "bulk-orders",
    products: "products",
    suppliers: "suppliers",
    dropshippers: "dropshippers",
    logistics: "logistics",
    ndr: "logistics",
    returns: "logistics",
    rto: "rto",
    payouts: "payouts",
    analytics: "analytics",
    reports: "analytics",
    team: "team",
    access: "team",
    "audit-log": "audit-log",
    compliance: "compliance",
    pricing: "pricing",
    support: "rto",
    categories: "products",
    resellers: "dropshippers",
    "get-all-suppliers": "suppliers",
    "get-all-resellers": "dropshippers",
    "get-all-kyc-verifications": "suppliers",
    "supplier-verify": "suppliers",
    config: "bulk-orders",
  };

  return directMap[cleanPath] ?? null;
}
