import { AccessRole } from "../models/access_role.js";
import {
  hasActionAccess,
  normalizePages,
  ADMIN_PAGES,
  getPageFromPath,
} from "../utils/rbac.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadAccessRole(req, _res, next) {
  try {
    if (!req.user?.userId || req.user?.role !== "ADMIN") {
      return next();
    }

    // Super Admin has no adminRoleId — skip role lookup
    if (!req.user.adminRoleId) {
      return next();
    } 

    // Guard: malformed UUID in stale JWT → ask user to re-login instead of crashing DB
    if (!UUID_REGEX.test(req.user.adminRoleId)) {
      return next(); // treat as no role — requireAdminPage will block if needed
    }

    const role = await AccessRole.findOne({
      where: { role_id: req.user.adminRoleId, status: "ACTIVE" },
    });

    req.accessRole = role || null;
    req.pages = normalizePages(role?.pages || []);
    return next();
  } catch (error) {
    console.error('[RBAC] loadAccessRole failed:', error.message, error);
    // Do NOT silently fall through to "no access" — return an explicit server error
    return _res.status(500).json({
      success: false,
      message: 'Permission check failed. Please try again or re-login.',
    });
  }
}

export function requireAdminPage(pageSlug, action = 'read') {
  return (req, res, next) => {
    if (req.user?.role !== "ADMIN") {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    // No adminRoleId = Super Admin, always allowed
    if (!req.user.adminRoleId) {
      return next();
    }

    if (!req.accessRole) {
      return res.status(403).json({
        success: false,
        message: "Your admin role is inactive or unavailable",
      });
    }

    if (!hasActionAccess(req.pages, pageSlug, action)) {
      return res.status(403).json({
        success: false,
        message: `You don't have ${action} access to this page`,
        page: pageSlug,
      });
    }

    return next();
  };
}

export function requireAdminPageForPath(req, res, next) {
  const pageSlug = getPageFromPath(req.path);
  if (!pageSlug) return next();

  // Auto-require write for mutating methods
  const action = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ? 'write' : 'read';
  return requireAdminPage(pageSlug, action)(req, res, next);
}

export function getCatalog() {
  return { pages: ADMIN_PAGES };
}
