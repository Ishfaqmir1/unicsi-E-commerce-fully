import axios from "axios";
import { Op } from "sequelize";
import sequelize from "../config/database.js";
import {
  ShopifyOrder,
  ShopifyOrderItem,
  ShopifyOrderStatusHistory,
  NdrCase,
  LedgerEntry,
  ShopifyStore,
  Inventory,
  ProductVariant,
} from "../models/index.js";
import { getPlatformFeeConfig } from "./paymentService.js";
import {
  applyLateDispatchPenaltyIfEligible,
  calculateOrderRtoPenaltyAmount,
} from "./penaltyService.js";
import { Notification } from "../models/index.js";
import { notifyNdrToSupplier, notifyNdrToDropshipper } from "../utils/email.js";

// ─── Courier status → internal status mapping ────────────────────────────────
const COURIER_STATUS_MAP = {
  // Velocity / Delhivery / generic statuses
  "pickup_pending":    { status: "Pending",    dropshipper: "Confirmed" },
  "pickup_done":       { status: "Dispatched", dropshipper: "Shipped" },
  "in_transit":        { status: "In_Transit", dropshipper: "In_Transit" },
  "out_for_delivery":  { status: "In_Transit", dropshipper: "In_Transit" },
  "delivered":         { status: "Delivered",  dropshipper: "Closed" },
  "rto_initiated":     { status: "In_Transit", dropshipper: "In_Transit" },
  "rto_delivered":     { status: "Cancelled",  dropshipper: "Cancelled" },
  "cancelled":        { status: "Cancelled",  dropshipper: "Cancelled" },
  "ndr":              { status: "In_Transit", dropshipper: "In_Transit" },
  "undelivered":      { status: "In_Transit", dropshipper: "In_Transit" },
};

// ─── Shipfast status → internal status mapping ──────────────────────────────
const SHIPFAST_STATUS_MAP = {
  "pending":                  { status: "Pending",     dropshipper: "Confirmed" },
  "rejected":                 { status: "Cancelled",   dropshipper: "Cancelled" },
  "processing":               { status: "Pending",     dropshipper: "Confirmed" },
  "ready_for_pickup":         { status: "Pending",     dropshipper: "Confirmed" },
  "pickup_scheduled":         { status: "Pending",     dropshipper: "Confirmed" },
  "not_picked":               { status: "Pending",     dropshipper: "Confirmed" },
  "in_transit":               { status: "In_Transit",  dropshipper: "In_Transit" },
  "out_for_delivery":         { status: "In_Transit",  dropshipper: "In_Transit" },
  "delivered":                { status: "Delivered",   dropshipper: "Closed" },
  "ndr_raised":               { status: "In_Transit",  dropshipper: "In_Transit" },
  "need_attention":           { status: "In_Transit",  dropshipper: "In_Transit" },
  "reattempt_delivery":       { status: "In_Transit",  dropshipper: "In_Transit" },
  "cancelled":                { status: "Cancelled",   dropshipper: "Cancelled" },
  "lost":                     { status: "Cancelled",   dropshipper: "Cancelled" },
  "rto_initiated":            { status: "In_Transit",  dropshipper: "In_Transit" },
  "rto_cancelled":            { status: "In_Transit",  dropshipper: "In_Transit" },
  "rto_in_transit":           { status: "In_Transit",  dropshipper: "In_Transit" },
  "rto_need_attention":       { status: "In_Transit",  dropshipper: "In_Transit" },
  "rto_delivered":            { status: "Cancelled",   dropshipper: "Cancelled" },
  "return_rejected":          { status: "Cancelled",   dropshipper: "Cancelled" },
  "return_pickup_scheduled":  { status: "In_Transit",  dropshipper: "In_Transit" },
  "return_not_picked":        { status: "In_Transit",  dropshipper: "In_Transit" },
  "return_qc_failed":         { status: "In_Transit",  dropshipper: "In_Transit" },
  "return_in_transit":        { status: "In_Transit",  dropshipper: "In_Transit" },
  "return_delivered":         { status: "Delivered",   dropshipper: "Closed" },
  "return_cancelled":         { status: "Cancelled",   dropshipper: "Cancelled" },
  "return_ndr_raised":        { status: "In_Transit",  dropshipper: "In_Transit" },
  "return_need_attention":    { status: "In_Transit",  dropshipper: "In_Transit" },
  "externally_fulfilled":     { status: "Delivered",   dropshipper: "Closed" },
};

const ORDER_HISTORY_ALLOWED_STATUSES = new Set([
  "pending",
  "confirmed",
  "processing",
  "dispatched",
  "shipped",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "ndr",
  "rto_initiated",
  "rto_delivered",
  "cancelled",
  "refunded",
]);

const normalizeHistoryStatusToken = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

const resolveOrderHistoryStatus = (eventStatus, fallbackStatus) => {
  const eventToken = normalizeHistoryStatusToken(eventStatus);
  if (ORDER_HISTORY_ALLOWED_STATUSES.has(eventToken)) {
    return eventToken;
  }

  const fallbackToken = normalizeHistoryStatusToken(fallbackStatus);
  if (ORDER_HISTORY_ALLOWED_STATUSES.has(fallbackToken)) {
    return fallbackToken;
  }

  return "pending";
};

/**
 * Process a courier tracking webhook push.
 * Called from POST /api/v1/webhooks/courier-tracking
 *
 * Expected payload:
 * {
 *   awb: "AWB123456",
 *   courier_status: "delivered",
 *   courier_name: "Velocity",
 *   location: "Delhi Hub",
 *   timestamp: "2026-04-23T10:00:00Z",
 *   remarks: "Delivered to customer",
 *   ndr_reason?: "customer_not_reachable"
 * }
 */
export const processTrackingUpdate = async (payload) => {
  const { awb, courier_status, courier_name, location, timestamp, remarks, ndr_reason } = payload;

  if (!awb || !courier_status) {
    throw new Error("awb and courier_status are required");
  }

  // Find order by AWB (tracking_number or awb_code)
  const order = await ShopifyOrder.findOne({
    where: { [Op.or]: [{ tracking_number: awb }, { awb_code: awb }] },
  });

  if (!order) {
    console.warn(`No order found for AWB: ${awb}`);
    return { success: false, message: `No order found for AWB: ${awb}` };
  }

  const normalizedStatus = courier_status.toLowerCase().replace(/[\s-]+/g, "_");
  const statusMapping = COURIER_STATUS_MAP[normalizedStatus];

  if (!statusMapping) {
    // Log unknown status but don't fail
    await ShopifyOrderStatusHistory.create({
      orderId: order.order_id,
      status: resolveOrderHistoryStatus(normalizedStatus, order.status),
      note: `Courier update: ${courier_status} at ${location || "unknown"} - ${remarks || ""}`,
      changed_at: timestamp || new Date(),
    });
    return { success: true, message: "Unknown status logged", awb };
  }

  const previousStatus = order.status;

  // Don't go backwards from terminal states
  const terminalStatuses = ["Delivered", "Cancelled", "Refunded"];
  if (terminalStatuses.includes(previousStatus)) {
    return { success: true, message: `Order already ${previousStatus}, skipping`, awb };
  }

  // Update order status
  order.status = statusMapping.status;
  order.dropshipper_order_status = statusMapping.dropshipper;
  await order.save();

  // Record status history
  await ShopifyOrderStatusHistory.create({
    orderId: order.order_id,
    status: resolveOrderHistoryStatus(normalizedStatus, statusMapping.status),
    note: `${courier_name || "Courier"}: ${courier_status} at ${location || "unknown"} - ${remarks || ""}`,
    changed_at: timestamp || new Date(),
  });

  if (statusMapping.status === "Dispatched" && previousStatus !== "Dispatched") {
    await applyLateDispatchPenaltyIfEligible(order, {
      dispatchedAt: timestamp || new Date(),
    });
  }

  if (normalizedStatus === "rto_initiated") {
    await applyResellerRtoPenaltyIfEligible(order);
  }

  // ─── Handle specific status events ──────────────────────────────────────

  // NDR: create NdrCase
  if (normalizedStatus === "ndr" || normalizedStatus === "undelivered") {
    await handleNDR(order, ndr_reason || "other", remarks);
  }

  // Delivered: update Shopify fulfillment + create ledger entries
  if (normalizedStatus === "delivered") {
    await handleDelivered(order);
  }

  // RTO delivered: release inventory back
  if (normalizedStatus === "rto_delivered") {
    await handleRTODelivered(order);
  }

  return {
    success: true,
    message: `Order ${order.order_id} updated to ${statusMapping.status}`,
    awb,
    previousStatus,
    newStatus: statusMapping.status,
  };
};

/**
 * Handle NDR — create NdrCase records for all order items + notify
 */
async function handleNDR(order, reason, remarks) {
  const items = await ShopifyOrderItem.findAll({
    where: { order_id: order.order_id },
  });

  if (!items.length) return;

  const validReasons = [
    "customer_not_reachable", "address_issue", "customer_refused",
    "fake_order", "delay", "other",
  ];

// Check for existing NDR cases — reopen "reattempt" ones, skip if already open
      const itemIds = items.map(i => i.item_id);
      const existingOpen = await NdrCase.findOne({
        where: {
          order_item_id: { [Op.in]: itemIds },
          status: { [Op.in]: ["created", "action_pending"] },
        },
      });
      if (existingOpen) return; // Already have an open NDR

      // Reopen cases that were in "reattempt" (delivery failed again)
      const reattemptCases = await NdrCase.findAll({
        where: {
          order_item_id: { [Op.in]: itemIds },
          status: "reattempt",
        },
      });
      if (reattemptCases.length > 0) {
        const awb = order.tracking_number || null;
        await NdrCase.update(
          {
            status: "action_pending",
            reason: validReasons.includes(reason) ? reason : "other",
            remarks: sequelize.literal(`remarks || E'\n---\n[' || NOW() || '] Reattempt failed — reason: ${reason}. Reopened for action.'`),
            next_action_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
          { where: { ndr_id: { [Op.in]: reattemptCases.map(c => c.ndr_id) } } }
        );
        // Notify about reattempt failure
        const ndrMsg = `Reattempt failed for order #${order.shopify_order_name || order.order_id} (AWB: ${awb || "N/A"}). Reason: ${reason}. Action required.`;
        const notifications = [];
        if (order.supplier_id) notifications.push({ user_id: order.supplier_id, user_type: "SUPPLIER", title: "NDR – Reattempt Failed", message: ndrMsg, type: "NDR", reference_id: order.order_id, reference_type: "SHOPIFY_ORDER" });
        if (order.dropshipper_id) notifications.push({ user_id: order.dropshipper_id, user_type: "RESELLER", title: "NDR – Reattempt Failed", message: ndrMsg, type: "NDR", reference_id: order.order_id, reference_type: "SHOPIFY_ORDER" });
        if (notifications.length) Notification.bulkCreate(notifications).catch(e => console.error("NDR reopen notification error:", e.message));
        return;
      }

  const ndrReason = validReasons.includes(reason) ? reason : "other";
  const awb = order.tracking_number || null;

  const ndrRecords = items.map(item => ({
    order_item_id: item.item_id,
    awb,
    reason: ndrReason,
    status: "action_pending",
    remarks: remarks || `NDR reported for AWB ${awb || "unknown"}`,
    next_action_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
  }));

  await NdrCase.bulkCreate(ndrRecords);

  // Send in-app notifications
  try {
    const notifications = [];
    const ndrMsg = `NDR raised for order #${order.shopify_order_name || order.order_id} (AWB: ${awb || "N/A"}). Reason: ${ndrReason}. Action required within 24 hours.`;

    if (order.supplier_id) {
      notifications.push({
        user_id: order.supplier_id,
        user_type: "SUPPLIER",
        title: "NDR – Action Required",
        message: ndrMsg,
        type: "NDR",
        reference_id: order.order_id,
        reference_type: "SHOPIFY_ORDER",
      });
    }

    if (order.dropshipper_id) {
      notifications.push({
        user_id: order.dropshipper_id,
        user_type: "RESELLER",
        title: "NDR Raised on Your Order",
        message: ndrMsg,
        type: "NDR",
        reference_id: order.order_id,
        reference_type: "SHOPIFY_ORDER",
      });
    }

    if (notifications.length) {
      await Notification.bulkCreate(notifications);
    }

    // Send email notifications (fire-and-forget)
    notifyNdrToSupplier(order, ndrReason, awb).catch(e => console.error("NDR supplier email failed:", e.message));
    notifyNdrToDropshipper(order, ndrReason, awb).catch(e => console.error("NDR dropshipper email failed:", e.message));
  } catch (notifErr) {
    console.error("NDR notification error (non-fatal):", notifErr.message);
  }
}

/**
 * Handle Delivered — sync to Shopify fulfillment + create ledger entries
 */
async function handleDelivered(order) {
  // 1. Update Shopify fulfillment
  await syncShopifyFulfillment(order);

  // 2. Create ledger entries
  await createDeliveryLedgerEntries(order);

  // 3. Update payment status
  if (order.payment_method === "COD") {
    order.payment_status = "cod_collected";
  } else {
    // Prepaid — mark as remitted (money already with platform)
    order.payment_status = "remitted";
  }
  await order.save();

  // 5. Auto-close any open NDR cases for this order
  await closeNdrCasesForOrder(order, "delivered");

  // 4. Release reserved inventory
  const items = await ShopifyOrderItem.findAll({
    where: { order_id: order.order_id },
  });
  for (const item of items) {
    const variant = await ProductVariant.findOne({
      where: { sku: item.sku },
    });
    if (variant) {
      await Inventory.update(
        { reserved_stock: sequelize.literal(`GREATEST(reserved_stock - ${item.quantity}, 0)`) },
        { where: { variant_id: variant.variant_id } }
      );
    }
  }
}

/**
 * Handle RTO — release inventory back to available + charge dropshipper
 */
async function handleRTODelivered(order) {
  const items = await ShopifyOrderItem.findAll({
    where: { order_id: order.order_id },
  });

  for (const item of items) {
    const variant = await ProductVariant.findOne({
      where: { sku: item.sku },
    });
    if (variant) {
      // Move from reserved back to available
      await Inventory.update(
        { reserved_stock: sequelize.literal(`GREATEST(reserved_stock - ${item.quantity}, 0)`) },
        { where: { variant_id: variant.variant_id } }
      );
      await Inventory.increment(
        { available_stock: item.quantity },
        { where: { variant_id: variant.variant_id } }
      );
    }
  }

  // Platform debit for courier RTO charges
  if (Number(order.rto_charges || 0) > 0) {
    const existingPlatformDebit = await LedgerEntry.findOne({
      where: {
        reference_type: "rto",
        reference_id: order.order_id,
        entity_type: "platform",
        transaction_type: "debit",
      },
      attributes: ["ledger_id"],
      raw: true,
    });

    if (!existingPlatformDebit) {
      await LedgerEntry.create({
        reference_type: "rto",
        reference_id: order.order_id,
        entity_type: "platform",
        entity_id: null,
        transaction_type: "debit",
        amount: Number(order.rto_charges),
        description: `RTO courier charges for order ${order.shopify_order_name} AWB ${order.tracking_number}`,
      });
    }
  }
  await applyResellerRtoPenaltyIfEligible(order);
  // Update payment status
  order.payment_status = "refunded";
  await order.save();

  // Auto-close NDR cases as RTO
  await closeNdrCasesForOrder(order, "rto");
}

/**
 * Close all open NDR cases for an order when delivery succeeds or RTO completes.
 */
async function closeNdrCasesForOrder(order, outcome) {
  try {
    const items = await ShopifyOrderItem.findAll({
      where: { order_id: order.order_id },
      attributes: ["item_id"],
    });
    if (!items.length) return;

    const newStatus = outcome === "delivered" ? "closed" : "rto";
    const remarkNote = outcome === "delivered"
      ? `[${new Date().toISOString()}] Auto-closed — delivery confirmed`
      : `[${new Date().toISOString()}] Auto-closed — RTO delivered`;

    const [updatedCount] = await NdrCase.update(
      {
        status: newStatus,
        remarks: sequelize.literal(`COALESCE(remarks, '') || E'\n---\n${remarkNote}'`),
      },
      {
        where: {
          order_item_id: { [Op.in]: items.map(i => i.item_id) },
          status: { [Op.in]: ["created", "action_pending", "reattempt"] },
        },
      }
    );

    if (updatedCount > 0) {
      const awb = order.tracking_number || "N/A";
      const orderLabel = order.shopify_order_name || order.order_id;
      const ndrMsg = outcome === "delivered"
        ? `NDR resolved — order #${orderLabel} (AWB: ${awb}) delivered successfully.`
        : `NDR resolved — order #${orderLabel} (AWB: ${awb}) returned to origin.`;
      const notifications = [];
      if (order.supplier_id) notifications.push({ user_id: order.supplier_id, user_type: "SUPPLIER", title: outcome === "delivered" ? "NDR – Delivered" : "NDR – RTO Complete", message: ndrMsg, type: "NDR", reference_id: order.order_id, reference_type: "SHOPIFY_ORDER" });
      if (order.dropshipper_id) notifications.push({ user_id: order.dropshipper_id, user_type: "RESELLER", title: outcome === "delivered" ? "NDR – Delivered" : "NDR – RTO Complete", message: ndrMsg, type: "NDR", reference_id: order.order_id, reference_type: "SHOPIFY_ORDER" });
      if (notifications.length) Notification.bulkCreate(notifications).catch(e => console.error("NDR close notification error:", e.message));
    }
  } catch (err) {
    console.error("closeNdrCasesForOrder error (non-fatal):", err.message);
  }
}

async function applyResellerRtoPenaltyIfEligible(order) {
  const orderId = String(order?.order_id || "").trim();
  const dropshipperId = String(order?.dropshipper_id || "").trim();
  if (!orderId || !dropshipperId) {
    return { applied: false, reason: "missing_order_or_dropshipper" };
  }

  const config = await getPlatformFeeConfig();
  const rtoCharge = await calculateOrderRtoPenaltyAmount(
    orderId,
    config.rtoDrpCharge || 75,
  );

  return sequelize.transaction(async (transaction) => {
    const lockedOrder = await ShopifyOrder.findOne({
      where: { order_id: orderId },
      attributes: ["order_id", "dropshipper_id", "shopify_order_name"],
      transaction,
      lock: transaction.LOCK.UPDATE,
      raw: true,
    });
    if (!lockedOrder) {
      return { applied: false, reason: "order_not_found" };
    }

    const existingResellerDebit = await LedgerEntry.findOne({
      where: {
        reference_type: "rto",
        reference_id: orderId,
        entity_type: "reseller",
        entity_id: dropshipperId,
        transaction_type: "debit",
      },
      attributes: ["ledger_id"],
      transaction,
      lock: transaction.LOCK.UPDATE,
      raw: true,
    });
    if (existingResellerDebit) {
      return {
        applied: false,
        reason: "already_penalized",
        ledger_id: existingResellerDebit.ledger_id,
      };
    }

    const entry = await LedgerEntry.create(
      {
        reference_type: "rto",
        reference_id: orderId,
        entity_type: "reseller",
        entity_id: dropshipperId,
        transaction_type: "debit",
        amount: rtoCharge,
        description: `RTO charge (INR ${rtoCharge}) for order ${lockedOrder.shopify_order_name || orderId}`,
      },
      { transaction },
    );

    return {
      applied: true,
      ledger_id: entry.ledger_id,
      amount: rtoCharge,
    };
  });
}

/**
 * Sync fulfillment to Shopify — marks the order as fulfilled with tracking
 */
async function syncShopifyFulfillment(order) {
  try {
    // Find the dropshipper's store
    const store = await ShopifyStore.findOne({
      where: { user_id: order.dropshipper_id, is_active: true },
    });

    if (!store || !store.access_token) {
      console.warn("No active store found for fulfillment sync");
      return;
    }

    const shop = store.store_url.replace("https://", "");
    const shopifyOrderId = order.shopify_order_id;

    // Step 1: Get fulfillment orders
    const fulfillmentOrdersRes = await axios.get(
      `https://${shop}/admin/api/2024-01/orders/${shopifyOrderId}/fulfillment_orders.json`,
      {
        headers: { "X-Shopify-Access-Token": store.access_token },
      }
    );

    const fulfillmentOrders = fulfillmentOrdersRes.data?.fulfillment_orders || [];
    const openFO = fulfillmentOrders.find(fo =>
      fo.status === "open" || fo.status === "in_progress"
    );

    if (!openFO) {
      console.warn("No open fulfillment order found for Shopify order:", shopifyOrderId);
      return;
    }

    // Step 2: Create fulfillment with tracking
    const fulfillmentPayload = {
      fulfillment: {
        line_items_by_fulfillment_order: [
          {
            fulfillment_order_id: openFO.id,
          },
        ],
        tracking_info: {
          number: order.tracking_number,
          company: order.tracking_carrier || "Courier",
          url: order.tracking_url || "",
        },
        notify_customer: true,
      },
    };

    const fulfillmentRes = await axios.post(
      `https://${shop}/admin/api/2024-01/fulfillments.json`,
      fulfillmentPayload,
      {
        headers: {
          "X-Shopify-Access-Token": store.access_token,
          "Content-Type": "application/json",
        },
      }
    );

    const fulfillment = fulfillmentRes.data?.fulfillment;
    if (fulfillment) {
      order.shopify_fulfillment_id = String(fulfillment.id);
      await order.save();
    }
  } catch (err) {
    console.error("Shopify fulfillment sync failed:", err.response?.data || err.message);
  }
}

/**
 * Create ledger entries on delivery — platform margin + supplier payout + dropshipper margin
 */
async function createDeliveryLedgerEntries(order) {
  const supplierPayout = Number(order.supplier_payout) || 0;
  const platformMargin = Number(order.platform_margin) || 0;
  const dropshipperMargin = Number(order.dropshipper_margin) || 0;

  // Platform earns margin (Courier Charge + Platform Fee)
  if (platformMargin > 0) {
    await LedgerEntry.create({
      reference_type: "commission",
      reference_id: order.order_id,
      entity_type: "platform",
      entity_id: null,
      transaction_type: "credit",
      amount: platformMargin,
      description: `Platform margin for order ${order.shopify_order_name}`,
    });
  }

  // Supplier payout (Transfer Price)
  if (supplierPayout > 0) {
    await LedgerEntry.create({
      reference_type: "order",
      reference_id: order.order_id,
      entity_type: "supplier",
      entity_id: order.supplier_id,
      transaction_type: "credit",
      amount: supplierPayout,
      description: `Supplier payout for order ${order.shopify_order_name}`,
    });
  }

  // Dropshipper margin credit
  if (dropshipperMargin > 0) {
    await LedgerEntry.create({
      reference_type: "order",
      reference_id: order.order_id,
      entity_type: "reseller",
      entity_id: order.dropshipper_id,
      transaction_type: "credit",
      amount: dropshipperMargin,
      description: `Dropshipper margin for order ${order.shopify_order_name}`,
    });
  }
}

// ─── Shipfast Webhook Handler ─────────────────────────────────────────────────

/**
 * Process a Shipfast webhook event.
 * Handles: status_change, tracking_addition, qc_update
 */
export const processShipfastWebhook = async (body) => {
  const { event, event_id, event_timestamp, data } = body;

  if (!event || !data) {
    console.warn(`Shipfast webhook: missing event or data (event_id: ${event_id || "unknown"})`);
    return { success: false, message: "Missing event or data" };
  }

  const awb = data.tracking_number || data.awb || data.awb_number || data.tracking_id;
  if (!awb) {
    console.warn(`Shipfast webhook: no tracking_number in payload (event: ${event}, event_id: ${event_id || "unknown"}, keys: ${Object.keys(data).join(",")})`);
    return { success: false, message: "Missing tracking_number in webhook data" };
  }

  // Find order by AWB
  const order = await ShopifyOrder.findOne({
    where: { [Op.or]: [{ tracking_number: awb }, { awb_code: awb }] },
  });

  if (!order) {
    console.warn(`Shipfast webhook: No order found for AWB ${awb} (event_id: ${event_id || "unknown"})`);
    return { success: false, message: `No order found for AWB: ${awb}` };
  }

  switch (event) {
    case "status_change":
      return await handleShipfastStatusChange(order, data, event_timestamp);

    case "tracking_addition":
      return await handleShipfastTracking(order, data, event_timestamp);

    case "qc_update":
      return await handleShipfastQCUpdate(order, data, event_timestamp);

    default:
      console.warn(`Shipfast webhook: Unknown event type "${event}" (event_id: ${event_id})`);
      return { success: true, message: `Unknown event "${event}" acknowledged` };
  }
};

/**
 * Handle Shipfast status_change event
 */
async function handleShipfastStatusChange(order, data, eventTimestamp) {
  const { status, carrier_name, ndr_reason, estimated_delivery_date, tracking_url, shipment_type } = data;

  const statusMapping = SHIPFAST_STATUS_MAP[status];
  if (!statusMapping) {
    // Log unknown status but don't fail
    await ShopifyOrderStatusHistory.create({
      orderId: order.order_id,
      status: resolveOrderHistoryStatus(status, order.status),
      note: `Shipfast: unknown status "${status}" from ${carrier_name || "courier"}`,
      changed_at: eventTimestamp || new Date(),
    });
    return { success: true, message: `Unknown Shipfast status "${status}" logged`, awb: data.tracking_number };
  }

  const previousStatus = order.status;

  // Don't regress terminal states
  const terminalStatuses = ["Delivered", "Cancelled", "Refunded"];
  if (terminalStatuses.includes(previousStatus)) {
    return { success: true, message: `Order already ${previousStatus}, skipping`, awb: data.tracking_number };
  }

  // Update order
  order.status = statusMapping.status;
  order.dropshipper_order_status = statusMapping.dropshipper;
  if (tracking_url) order.tracking_url = tracking_url;
  if (estimated_delivery_date) order.estimated_delivery_date = estimated_delivery_date;
  await order.save();

  // Record history
  await ShopifyOrderStatusHistory.create({
    orderId: order.order_id,
    status: resolveOrderHistoryStatus(status, statusMapping.status),
    note: `Shipfast: ${status} via ${carrier_name || "courier"}${ndr_reason ? ` — NDR: ${ndr_reason}` : ""}`,
    changed_at: eventTimestamp || new Date(),
  });

  if (statusMapping.status === "Dispatched" && previousStatus !== "Dispatched") {
    await applyLateDispatchPenaltyIfEligible(order, {
      dispatchedAt: eventTimestamp || new Date(),
    });
  }

  if (status === "rto_initiated") {
    await applyResellerRtoPenaltyIfEligible(order);
  }

  // Handle specific events
  if (status === "ndr_raised" || status === "need_attention") {
    await handleNDR(order, mapShipfastNdrReason(ndr_reason), ndr_reason || "NDR raised by Shipfast");
  }

  if (status === "delivered") {
    await handleDelivered(order);
  }

  if (status === "rto_delivered") {
    await handleRTODelivered(order);
  }

  if (status === "lost") {
    // Lost shipments — similar to RTO but flagged differently
    await handleRTODelivered(order);
  }

  return {
    success: true,
    message: `Order ${order.order_id} updated to ${statusMapping.status}`,
    awb: data.tracking_number,
    previousStatus,
    newStatus: statusMapping.status,
  };
}

/**
 * Handle Shipfast tracking_addition event
 */
async function handleShipfastTracking(order, data, eventTimestamp) {
  const { new_tracking, carrier_name, tracking_url } = data;

  if (tracking_url && tracking_url !== order.tracking_url) {
    order.tracking_url = tracking_url;
    await order.save();
  }

  if (new_tracking) {
    await ShopifyOrderStatusHistory.create({
      orderId: order.order_id,
      status: resolveOrderHistoryStatus("tracking_addition", order.status || "in_transit"),
      note: `Shipfast tracking: ${new_tracking.remarks || "update"} at ${new_tracking.location || "unknown"} via ${carrier_name || "courier"}`,
      changed_at: new_tracking.event_date_time || eventTimestamp || new Date(),
    });
  }

  return { success: true, message: "Tracking event recorded", awb: data.tracking_number };
}

/**
 * Handle Shipfast qc_update event (return QC)
 */
async function handleShipfastQCUpdate(order, data, eventTimestamp) {
  const { qc_status, qc_failure_reason, qc_images, carrier_name } = data;

  await ShopifyOrderStatusHistory.create({
    orderId: order.order_id,
    status: resolveOrderHistoryStatus("qc_update", order.status || "in_transit"),
    note: `Shipfast QC: ${qc_status}${qc_failure_reason ? ` — ${qc_failure_reason}` : ""} via ${carrier_name || "courier"}${qc_images?.length ? ` (${qc_images.length} images)` : ""}`,
    changed_at: eventTimestamp || new Date(),
  });

  return { success: true, message: `QC update recorded: ${qc_status}`, awb: data.tracking_number };
}

/**
 * Map Shipfast NDR reason text to our enum values
 */
function mapShipfastNdrReason(reason) {
  if (!reason) return "other";
  const r = reason.toLowerCase();
  if (r.includes("not reachable") || r.includes("unreachable")) return "customer_not_reachable";
  if (r.includes("address") || r.includes("wrong")) return "address_issue";
  if (r.includes("refused") || r.includes("reject")) return "customer_refused";
  if (r.includes("fake")) return "fake_order";
  if (r.includes("delay")) return "delay";
  return "other";
}


