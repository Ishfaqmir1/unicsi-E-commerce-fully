import { Op } from "sequelize";
import sequelize from "../config/database.js";
import {
  LedgerEntry,
  PlatformSetting,
  Product,
  ShopifyOrder,
  ShopifyOrderItem,
  ShopifyOrderStatusHistory,
} from "../models/index.js";

const PAYMENT_CONFIG_KEY = "PAYMENT_CONFIG";
const DEFAULT_LATE_DISPATCH_PENALTY_AMOUNT = 120;
const DEFAULT_LATE_DISPATCH_DELAY_HOURS = 48;
const DEFAULT_RTO_FALLBACK_CHARGE = 75;
export const LATE_DISPATCH_PENALTY_MARKER = "[LATE_DISPATCH_PENALTY]";

const toFiniteNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const clamp = (value, min, max) => {
  return Math.min(max, Math.max(min, value));
};

const toMoney = (value, fallback = 0) => {
  const numeric = toFiniteNumber(value, fallback);
  return Math.round(numeric * 100) / 100;
};

const toPositiveNumber = (value, fallback) => {
  const parsed = toFiniteNumber(value, fallback);
  if (!Number.isFinite(parsed)) return fallback;
  if (parsed <= 0) return fallback;
  return parsed;
};

const toDateOrNull = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

function getBaseLateDispatchConfig(settingValue) {
  const value =
    settingValue && typeof settingValue === "object" ? settingValue : {};
  const enabledRaw = value.lateDispatchPenaltyEnabled;
  const enabled =
    enabledRaw === undefined || enabledRaw === null
      ? true
      : Boolean(enabledRaw);

  return {
    enabled,
    amount: clamp(
      toMoney(
        value.lateDispatchPenaltyAmount,
        DEFAULT_LATE_DISPATCH_PENALTY_AMOUNT,
      ),
      0,
      10000000,
    ),
    delayHours: clamp(
      toPositiveNumber(
        value.lateDispatchDelayHours,
        DEFAULT_LATE_DISPATCH_DELAY_HOURS,
      ),
      0.01,
      720,
    ),
  };
}

export async function getLateDispatchPenaltyConfig() {
  const row = await PlatformSetting.findOne({
    where: { setting_key: PAYMENT_CONFIG_KEY },
    attributes: ["setting_value"],
    raw: true,
  });
  return getBaseLateDispatchConfig(row?.setting_value);
}

async function resolveConfirmedAt(orderId) {
  const history = await ShopifyOrderStatusHistory.findOne({
    where: {
      orderId,
      status: "confirmed",
    },
    order: [["changed_at", "ASC"]],
    attributes: ["changed_at"],
    raw: true,
  });
  return toDateOrNull(history?.changed_at);
}

export async function applyLateDispatchPenaltyIfEligible(order, options = {}) {
  const orderId = String(order?.order_id || "").trim();
  const supplierId = String(order?.supplier_id || "").trim();
  if (!orderId || !supplierId) {
    return { applied: false, reason: "missing_order_or_supplier" };
  }

  const config = await getLateDispatchPenaltyConfig();
  if (!config.enabled || config.amount <= 0) {
    return { applied: false, reason: "rule_disabled_or_zero_amount", config };
  }

  const dispatchedAt =
    toDateOrNull(options.dispatchedAt) ||
    toDateOrNull(order?.updated_at || order?.updatedAt) ||
    new Date();
  const confirmedAt =
    toDateOrNull(options.confirmedAt) ||
    (await resolveConfirmedAt(orderId)) ||
    toDateOrNull(order?.created_at || order?.createdAt) ||
    dispatchedAt;

  const delayHours =
    (dispatchedAt.getTime() - confirmedAt.getTime()) / (60 * 60 * 1000);
  if (!Number.isFinite(delayHours) || delayHours <= config.delayHours) {
    return {
      applied: false,
      reason: "within_dispatch_window",
      delayHours,
      thresholdHours: config.delayHours,
    };
  }

  const appliedAmount = toMoney(config.amount, DEFAULT_LATE_DISPATCH_PENALTY_AMOUNT);
  const roundedDelay = Math.round(delayHours * 100) / 100;
  const description = `${LATE_DISPATCH_PENALTY_MARKER} Late dispatch penalty for order ${order.shopify_order_name || orderId} (delay ${roundedDelay}h > ${config.delayHours}h threshold)`;
  return sequelize.transaction(async (transaction) => {
    const lockedOrder = await ShopifyOrder.findOne({
      where: { order_id: orderId },
      attributes: ["order_id"],
      transaction,
      lock: transaction.LOCK.UPDATE,
      raw: true,
    });

    if (!lockedOrder) {
      return { applied: false, reason: "order_not_found" };
    }

    const existing = await LedgerEntry.findOne({
      where: {
        entity_type: "supplier",
        entity_id: supplierId,
        transaction_type: "debit",
        reference_type: "order",
        reference_id: orderId,
        description: { [Op.iLike]: `%${LATE_DISPATCH_PENALTY_MARKER}%` },
      },
      attributes: ["ledger_id"],
      transaction,
      lock: transaction.LOCK.UPDATE,
      raw: true,
    });

    if (existing) {
      return {
        applied: false,
        reason: "already_penalized",
        ledger_id: existing.ledger_id,
      };
    }

    const entry = await LedgerEntry.create(
      {
        reference_type: "order",
        reference_id: orderId,
        entity_type: "supplier",
        entity_id: supplierId,
        transaction_type: "debit",
        amount: appliedAmount,
        description,
      },
      { transaction },
    );

    return {
      applied: true,
      ledger_id: entry.ledger_id,
      amount: appliedAmount,
      delayHours: roundedDelay,
      thresholdHours: config.delayHours,
    };
  });
}

export async function applyLateDispatchPenaltyForOverduePendingOrders(options = {}) {
  const config = await getLateDispatchPenaltyConfig();
  if (!config.enabled || config.amount <= 0) {
    return {
      scanned: 0,
      applied: 0,
      skipped: 0,
      reason: "rule_disabled_or_zero_amount",
    };
  }

  const limit = Math.max(
    1,
    Math.min(500, Math.trunc(toFiniteNumber(options.limit, 200))),
  );
  const now = options.now ? new Date(options.now) : new Date();
  const cutoff = new Date(now.getTime() - config.delayHours * 60 * 60 * 1000);

  const candidateOrders = await ShopifyOrder.findAll({
    where: {
      status: { [Op.in]: ["Pending", "Hold"] },
      dropshipper_order_status: "Confirmed",
      createdAt: { [Op.lte]: cutoff },
    },
    attributes: [
      "order_id",
      "supplier_id",
      "shopify_order_name",
      "createdAt",
      "status",
    ],
    order: [["createdAt", "ASC"]],
    limit,
    raw: true,
  });

  let applied = 0;
  let skipped = 0;
  for (const order of candidateOrders) {
    try {
      const result = await applyLateDispatchPenaltyIfEligible(order, {
        dispatchedAt: now,
      });
      if (result?.applied) {
        applied += 1;
      } else {
        skipped += 1;
      }
    } catch {
      skipped += 1;
    }
  }

  return {
    scanned: candidateOrders.length,
    applied,
    skipped,
    cutoff: cutoff.toISOString(),
  };
}

export async function calculateOrderRtoPenaltyAmount(orderId, fallbackAmount) {
  const normalizedOrderId = String(orderId || "").trim();
  if (!normalizedOrderId) {
    return toMoney(
      fallbackAmount,
      DEFAULT_RTO_FALLBACK_CHARGE,
    );
  }

  const items = await ShopifyOrderItem.findAll({
    where: { order_id: normalizedOrderId },
    attributes: ["product_id", "quantity"],
    raw: true,
  });

  const productIds = Array.from(
    new Set(
      items
        .map((item) => String(item.product_id || "").trim())
        .filter(Boolean),
    ),
  );

  let productAmountMap = new Map();
  if (productIds.length > 0) {
    const products = await Product.findAll({
      where: { product_id: { [Op.in]: productIds } },
      attributes: ["product_id", "rto_amount", "rto_enabled"],
      raw: true,
    });

    productAmountMap = new Map(
      products.map((product) => [
        String(product.product_id || "").trim(),
        {
          enabled: product.rto_enabled !== false,
          amount: toMoney(product.rto_amount, 0),
        },
      ]),
    );
  }

  const computedTotal = items.reduce((sum, item) => {
    const productId = String(item.product_id || "").trim();
    const quantity = Math.max(1, Math.trunc(toFiniteNumber(item.quantity, 1)));
    const productMeta = productAmountMap.get(productId);
    if (!productMeta || !productMeta.enabled || productMeta.amount <= 0) {
      return sum;
    }
    return sum + productMeta.amount * quantity;
  }, 0);

  const computedRounded = toMoney(computedTotal, 0);
  if (computedRounded > 0) {
    return computedRounded;
  }

  return toMoney(
    fallbackAmount,
    DEFAULT_RTO_FALLBACK_CHARGE,
  );
}
