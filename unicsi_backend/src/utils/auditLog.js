import { AdminActivityLog } from "../models/index.js";

export async function logActivity({ actorId, actionType, targetId, targetType, result = "SUCCESS", reason = null, metadata = null, ipAddress = null, sessionId = null }) {
  try {
    await AdminActivityLog.create({
      actor_id: actorId,
      action_type: actionType,
      target_id: String(targetId ?? ""),
      target_type: targetType,
      result,
      reason,
      metadata,
      ip_address: ipAddress,
      session_id: sessionId,
    });
  } catch (err) {
    console.error("Audit log write failed:", err);
  }
}

export function logActivityFromReq(req, { actionType, targetId, targetType, result = "SUCCESS", reason = null, metadata = null }) {
  return logActivity({
    actorId: req.user?.userId,
    actionType,
    targetId: String(targetId ?? ""),
    targetType,
    result,
    reason,
    metadata,
    ipAddress: req.ip || req.headers["x-forwarded-for"],
    sessionId: req.headers.cookie ? "cookie-session" : null,
  });
}

// Common action types
export const ACTION_TYPES = {
  // Product actions
  APPROVED_PRODUCT: "APPROVED_PRODUCT",
  REJECTED_PRODUCT: "REJECTED_PRODUCT",
  DELETED_PRODUCT: "DELETED_PRODUCT",
  UPDATED_PRODUCT: "UPDATED_PRODUCT",

  // Supplier actions
  APPROVED_SUPPLIER: "APPROVED_SUPPLIER",
  REJECTED_SUPPLIER: "REJECTED_SUPPLIER",
  SUSPENDED_SUPPLIER: "SUSPENDED_SUPPLIER",

  // Dropshipper actions
  APPROVED_DROPSHIPPER: "APPROVED_DROPSHIPPER",
  REJECTED_DROPSHIPPER: "REJECTED_DROPSHIPPER",
  VERIFIED_DROPSHIPPER_KYC: "VERIFIED_DROPSHIPPER_KYC",

  // Payout actions
  RELEASED_SUPPLIER_PAYOUT: "RELEASED_SUPPLIER_PAYOUT",
  RELEASED_DROPSHIPPER_PAYOUT: "RELEASED_DROPSHIPPER_PAYOUT",
  APPLIED_PENALTY: "APPLIED_PENALTY",

  // Order actions
  CANCELLED_ORDER: "CANCELLED_ORDER",
  PROCESSED_BULK_ORDER: "PROCESSED_BULK_ORDER",

  // Courier/Logistics
  REASSIGNED_COURIER: "REASSIGNED_COURIER",

  // Bulk order payment
  VERIFIED_BULK_PAYMENT: "VERIFIED_BULK_PAYMENT",
  REJECTED_BULK_PAYMENT: "REJECTED_BULK_PAYMENT",

  // Support tickets
  RESOLVED_TICKET: "RESOLVED_TICKET",
  UPDATED_TICKET: "UPDATED_TICKET",

  // Role actions
  CREATED_ROLE: "CREATED_ROLE",
  UPDATED_ROLE: "UPDATED_ROLE",
  DELETED_ROLE: "DELETED_ROLE",
  ASSIGNED_ROLE: "ASSIGNED_ROLE",

  // User actions
  CREATED_USER: "CREATED_USER",
  UPDATED_USER: "UPDATED_USER",
  DELETED_USER: "DELETED_USER",

  // Category actions
  CREATED_CATEGORY: "CREATED_CATEGORY",
  UPDATED_CATEGORY: "UPDATED_CATEGORY",
  DELETED_CATEGORY: "DELETED_CATEGORY",

  // Reseller actions
  UPDATED_RESELLER_STATUS: "UPDATED_RESELLER_STATUS",

  // Bilti actions
  REVIEWED_BILTI: "REVIEWED_BILTI",

  // Settings
  UPDATED_SETTINGS: "UPDATED_SETTINGS",
  UPDATED_PRICING: "UPDATED_PRICING",
};

export const TARGET_TYPES = {
  PRODUCT: "PRODUCT",
  SUPPLIER: "SUPPLIER",
  DROPSHIPPER: "DROPSHIPPER",
  ORDER: "ORDER",
  USER: "USER",
  ROLE: "ROLE",
  PAYOUT: "PAYOUT",
  TICKET: "TICKET",
  CATEGORY: "CATEGORY",
  RESELLER: "RESELLER",
  BULK_ORDER: "BULK_ORDER",
  BILTI: "BILTI",
  COURIER: "COURIER",
  SETTINGS: "SETTINGS",
};