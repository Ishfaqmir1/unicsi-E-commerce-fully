import { Op } from "sequelize";
import sequelize from "../config/database.js";
import {
  LedgerEntry,
  Settlement,
  ShopifyOrder,
  PlatformSetting,
} from "../models/index.js";

// ─── Constants ────────────────────────────────────────────────────────────────
const RTO_CHARGE_DROPSHIPPER = 75; // Fixed ₹75 RTO charge
const DEFAULT_PLATFORM_FEE_PCT = 5; // 5% default if not configured
const DEFAULT_PAYOUT_CYCLE_DAYS = 3; // T+3 default

// ─── Base Price Computation ───────────────────────────────────────────────────

/**
 * Compute base price for a product.
 * Base Price = Transfer Price + Courier Charge + Platform Fee
 *
 * @param {number} transferPrice - Supplier's transfer price
 * @param {number|null} shippingCharge - Default shipping charge (courier)
 * @param {number|null} platformFee - Platform fee per unit
 * @returns {number}
 */
export function computeBasePrice(transferPrice, shippingCharge, platformFee) {
  const tp = Number(transferPrice) || 0;
  const c = Number(shippingCharge) || 0;
  const p = Number(platformFee) || 0;
  return Math.round((tp + c + p) * 100) / 100;
}

/**
 * Get platform fee config from platform_settings.
 * Falls back to DEFAULT_PLATFORM_FEE_PCT if not configured.
 */
export async function getPlatformFeeConfig() {
  try {
    const setting = await PlatformSetting.findOne({
      where: { setting_key: "PAYMENT_CONFIG" },
    });
    if (setting?.setting_value) {
      return {
        platformFeePct: setting.setting_value.platformFeePct ?? DEFAULT_PLATFORM_FEE_PCT,
        fixedPlatformFee: setting.setting_value.fixedPlatformFee ?? null,
        rtoDrpCharge: setting.setting_value.rtoDrpCharge ?? RTO_CHARGE_DROPSHIPPER,
        payoutCycleDays: setting.setting_value.payoutCycleDays ?? DEFAULT_PAYOUT_CYCLE_DAYS,
        minDropshipperBalance: setting.setting_value.minDropshipperBalance ?? 500,
      };
    }
  } catch {
    // ignore — use defaults
  }
  return {
    platformFeePct: DEFAULT_PLATFORM_FEE_PCT,
    fixedPlatformFee: null,
    rtoDrpCharge: RTO_CHARGE_DROPSHIPPER,
    payoutCycleDays: DEFAULT_PAYOUT_CYCLE_DAYS,
    minDropshipperBalance: 500,
  };
}

/**
 * Calculate the platform fee for a given transfer price.
 * Uses fixed fee if set, otherwise percentage.
 */
export async function calculatePlatformFee(transferPrice) {
  const config = await getPlatformFeeConfig();
  if (config.fixedPlatformFee !== null && config.fixedPlatformFee > 0) {
    return Number(config.fixedPlatformFee);
  }
  return Math.round(Number(transferPrice) * (config.platformFeePct / 100) * 100) / 100;
}

// ─── Wallet / Ledger Helpers ──────────────────────────────────────────────────

/**
 * Get wallet balance for an entity by summing ledger entries.
 * @param {string} entityType - "platform" | "supplier" | "reseller"
 * @param {string|null} entityId - UUID or null for platform
 * @returns {{ balance: number, totalCredit: number, totalDebit: number }}
 */
export async function getWalletBalance(entityType, entityId) {
  const where = { entity_type: entityType };
  if (entityId) where.entity_id = entityId;

  const [result] = await LedgerEntry.findAll({
    where,
    attributes: [
      [sequelize.fn("COALESCE", sequelize.fn("SUM",
        sequelize.literal(`CASE WHEN transaction_type = 'credit' THEN amount ELSE 0 END`)
      ), 0), "totalCredit"],
      [sequelize.fn("COALESCE", sequelize.fn("SUM",
        sequelize.literal(`CASE WHEN transaction_type = 'debit' THEN amount ELSE 0 END`)
      ), 0), "totalDebit"],
    ],
    raw: true,
  });

  const totalCredit = Number(result.totalCredit) || 0;
  const totalDebit = Number(result.totalDebit) || 0;
  return {
    balance: Math.round((totalCredit - totalDebit) * 100) / 100,
    totalCredit,
    totalDebit,
  };
}

// ─── COD Remittance Status ────────────────────────────────────────────────────

/**
 * Mark orders as COD remitted (courier has sent money to Unicsi).
 * Called by admin when they confirm COD remittance from the courier partner.
 * @param {string[]} orderIds - Array of order UUIDs
 */
export async function markCodRemitted(orderIds) {
  const [count] = await ShopifyOrder.update(
    { payment_status: "remitted" },
    {
      where: {
        order_id: { [Op.in]: orderIds },
        payment_method: "COD",
        payment_status: "cod_collected",
      },
    },
  );
  return count;
}

// ─── Settlement Creation ──────────────────────────────────────────────────────

/**
 * Create a settlement for an entity (supplier or reseller/seller).
 * Aggregates unsettled ledger credits, creates a settlement record,
 * and marks the ledger entries as part of this settlement.
 *
 * @param {string} entityType - "supplier" or "seller" (reseller)
 * @param {string} entityId - UUID
 * @returns {Settlement|null}
 */
export async function createSettlement(entityType, entityId) {
  const ledgerEntityType = entityType === "seller" ? "reseller" : entityType;
  const config = await getPlatformFeeConfig();
  const days = config.payoutCycleDays || DEFAULT_PAYOUT_CYCLE_DAYS;
  const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  // Find orders eligible for payout (delivered T+N days ago)
  const idField = entityType === "supplier" ? "supplier_id" : "dropshipper_id";
  const eligibleOrders = await ShopifyOrder.findAll({
    where: {
      [idField]: entityId,
      status: "Delivered",
      payment_status: { [Op.in]: ["cod_collected", "remitted"] },
      updatedAt: { [Op.lte]: cutoffDate },
    },
    attributes: ["order_id"],
  });

  if (eligibleOrders.length === 0) {
    return null; // No eligible orders yet (T+N not elapsed)
  }

  const eligibleOrderIds = eligibleOrders.map(o => o.order_id);

  // Sum only ledger credits linked to eligible orders
  const [result] = await LedgerEntry.findAll({
    where: {
      entity_type: ledgerEntityType,
      entity_id: entityId,
      transaction_type: "credit",
      reference_id: { [Op.in]: eligibleOrderIds },
    },
    attributes: [
      [sequelize.fn("COALESCE", sequelize.fn("SUM", sequelize.col("amount")), 0), "eligibleCredit"],
    ],
    raw: true,
  });

  const eligibleCredit = Number(result.eligibleCredit) || 0;
  if (eligibleCredit <= 0) {
    return null;
  }

  // For dropshippers, hold minimum balance
  let settleableAmount = eligibleCredit;
  if (ledgerEntityType === "reseller") {
    const { balance } = await getWalletBalance(ledgerEntityType, entityId);
    const minBal = config.minDropshipperBalance || 500;
    const maxPayout = Math.max(balance - minBal, 0);
    settleableAmount = Math.min(eligibleCredit, maxPayout);
    if (settleableAmount <= 0) {
      return null; // Below minimum balance
    }
  }

  return await Settlement.create({
    entity_type: entityType,
    entity_id: entityId,
    amount: settleableAmount,
    settlement_status: "pending",
  });
}

/**
 * Process (complete) a settlement — mark as completed with bank reference.
 * Creates a debit ledger entry to reflect the payout.
 */
export async function processSettlement(settlementId, bankReference, paymentProof) {
  const settlement = await Settlement.findByPk(settlementId);
  if (!settlement || settlement.settlement_status !== "pending") {
    return null;
  }

  if (!bankReference) {
    throw new Error("Bank reference / UTR number is required");
  }

  const ledgerEntityType = settlement.entity_type === "seller" ? "reseller" : settlement.entity_type;

  // Create debit ledger entry for the payout
  await LedgerEntry.create({
    reference_type: "payout",
    reference_id: settlement.settlement_id,
    entity_type: ledgerEntityType,
    entity_id: settlement.entity_id,
    transaction_type: "debit",
    amount: settlement.amount,
    description: `Payout settlement ${settlement.settlement_id} — ${bankReference}`,
  });

  // Mark settlement as completed
  settlement.settlement_status = "completed";
  settlement.bank_reference = bankReference;
  settlement.payment_proof = paymentProof || null;
  settlement.settlement_date = new Date();
  await settlement.save();

  // Mark only the orders whose ledger credits were included in this settlement.
  // Find them via the credit ledger entries that reference eligible order IDs.
  const settledCredits = await LedgerEntry.findAll({
    where: {
      entity_type: ledgerEntityType,
      entity_id: settlement.entity_id,
      transaction_type: "credit",
      reference_type: "order",
    },
    attributes: ["reference_id"],
    raw: true,
  });
  const settledOrderIds = [...new Set(settledCredits.map(e => e.reference_id))];

  if (settledOrderIds.length > 0) {
    const idField = settlement.entity_type === "supplier" ? "supplier_id" : "dropshipper_id";
    await ShopifyOrder.update(
      { payment_status: "settled" },
      {
        where: {
          order_id: { [Op.in]: settledOrderIds },
          payment_status: { [Op.in]: ["cod_collected", "remitted"] },
          [idField]: settlement.entity_id,
          status: "Delivered",
        },
      },
    );
  }

  return settlement;
}

// ─── Payout Eligibility ───────────────────────────────────────────────────────

/**
 * Get orders eligible for payout (delivered T+N days ago).
 * @param {string} entityType - "supplier" or "reseller"
 * @param {string} entityId - UUID
 * @returns {ShopifyOrder[]}
 */
export async function getPayoutEligibleOrders(entityType, entityId) {
  const config = await getPlatformFeeConfig();
  const days = config.payoutCycleDays || DEFAULT_PAYOUT_CYCLE_DAYS;
  const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const idField = entityType === "supplier" ? "supplier_id" : "dropshipper_id";
  return await ShopifyOrder.findAll({
    where: {
      [idField]: entityId,
      status: "Delivered",
      payment_status: { [Op.in]: ["cod_collected", "remitted"] },
      updatedAt: { [Op.lte]: cutoffDate },
    },
    order: [["updatedAt", "ASC"]],
  });
}
