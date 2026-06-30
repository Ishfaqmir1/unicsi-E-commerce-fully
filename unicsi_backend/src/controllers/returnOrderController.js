import { ReturnOrder } from "../models/return_orders.js";
import { ReturnStatusHistory } from "../models/return_status_history.js";
import { ShopifyOrder } from "../models/shopify_orders.js";
import { ShopifyOrderItem } from "../models/shopify_order_items.js";
import { Op } from "sequelize";
import sequelize from "../config/database.js";

// ─── Helper: add status history entry ────────────────────────
async function addStatusHistory(return_id, status, changed_by, remarks, transaction) {
  await ReturnStatusHistory.create(
    { return_id, status, changed_by, remarks },
    { transaction }
  );
}

// ─── POST /returns — Create a return request ────────────────
export const createReturnRequest = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const {
      order_id,
      order_item_id,
      supplier_id,
      return_type,
      reason,
      reason_details,
      quantity,
      images,
      pickup_address,
    } = req.body;

    if (!order_id || !supplier_id || !reason) {
      return res.status(400).json({ success: false, message: "order_id, supplier_id and reason are required" });
    }

    // Verify the order exists
    const order = await ShopifyOrder.findByPk(order_id, { transaction: t });
    if (!order) {
      await t.rollback();
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    // Check if a return already exists for this order/item
    const existingReturn = await ReturnOrder.findOne({
      where: {
        order_id,
        ...(order_item_id && { order_item_id }),
        status: { [Op.notIn]: ["closed", "cancelled", "rejected"] },
      },
      transaction: t,
    });
    if (existingReturn) {
      await t.rollback();
      return res.status(409).json({ success: false, message: "An active return request already exists for this order/item" });
    }

    const returnOrder = await ReturnOrder.create(
      {
        order_id,
        order_item_id: order_item_id || null,
        dropshipper_id: order.dropshipper_id,
        supplier_id,
        return_type: return_type || "return",
        reason,
        reason_details,
        quantity: quantity || 1,
        images,
        pickup_address,
      },
      { transaction: t }
    );

    await addStatusHistory(returnOrder.return_id, "requested", req.user?.id, "Return request created", t);

    await t.commit();
    return res.status(201).json({ success: true, data: returnOrder });
  } catch (error) {
    await t.rollback();
    console.error("createReturnRequest error:", error);
    return res.status(500).json({ success: false, message: "Failed to create return request" });
  }
};

// ─── GET /returns — List return orders (with filters & pagination) ──
export const listReturnOrders = async (req, res) => {
  try {
    const {
      status,
      return_type,
      supplier_id,
      dropshipper_id,
      order_id,
      page = 1,
      limit = 20,
      sort_by = "created_at",
      sort_order = "DESC",
    } = req.query;

    const where = {};
    if (status) where.status = status;
    if (return_type) where.return_type = return_type;
    if (supplier_id) where.supplier_id = supplier_id;
    if (dropshipper_id) where.dropshipper_id = dropshipper_id;
    if (order_id) where.order_id = order_id;

    const offset = (Math.max(1, Number(page)) - 1) * Number(limit);
    const allowedSortFields = ["created_at", "updated_at", "refund_amount", "status"];
    const orderField = allowedSortFields.includes(sort_by) ? sort_by : "created_at";
    const direction = sort_order.toUpperCase() === "ASC" ? "ASC" : "DESC";

    const { count, rows } = await ReturnOrder.findAndCountAll({
      where,
      include: [
        {
          model: ShopifyOrder,
          as: "order",
          attributes: ["order_id", "shopify_order_name", "customer_first_name", "customer_last_name", "customer_phone", "total_price", "status"],
        },
        {
          model: ShopifyOrderItem,
          as: "order_item",
          attributes: ["item_id", "title", "variant_title", "quantity", "price", "sku"],
          required: false,
        },
        {
          model: ReturnStatusHistory,
          as: "status_history",
          attributes: ["history_id", "status", "remarks", "changed_by", "changed_at"],
          required: false,
        },
      ],
      order: [[orderField, direction]],
      limit: Number(limit),
      offset,
    });

    return res.status(200).json({
      success: true,
      data: rows,
      pagination: {
        total: count,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(count / Number(limit)),
      },
    });
  } catch (error) {
    console.error("listReturnOrders error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch return orders" });
  }
};

// ─── GET /returns/stats — Return order statistics ────────────
export const getReturnStats = async (req, res) => {
  try {
    const [results] = await sequelize.query(`
      SELECT
        status,
        COUNT(*) AS count,
        COALESCE(SUM(refund_amount), 0) AS total_refund_amount
      FROM return_orders
      GROUP BY status
      ORDER BY count DESC
    `);

    const total = results.reduce((sum, r) => sum + Number(r.count), 0);

    return res.status(200).json({
      success: true,
      data: {
        total,
        by_status: results,
      },
    });
  } catch (error) {
    console.error("getReturnStats error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch return stats" });
  }
};

// ─── GET /returns/:return_id — Get single return order ──────
export const getReturnById = async (req, res) => {
  try {
    const { return_id } = req.params;

    const returnOrder = await ReturnOrder.findByPk(return_id, {
      include: [
        {
          model: ShopifyOrder,
          as: "order",
          attributes: ["order_id", "shopify_order_name", "shopify_order_number", "customer_first_name", "customer_last_name", "customer_email", "customer_phone", "shipping_address", "total_price", "payment_method", "status"],
        },
        {
          model: ShopifyOrderItem,
          as: "order_item",
          attributes: ["item_id", "title", "variant_title", "quantity", "price", "sku", "cost_price"],
          required: false,
        },
        {
          model: ReturnStatusHistory,
          as: "status_history",
          attributes: ["history_id", "status", "remarks", "changed_by", "changed_at"],
          order: [["changed_at", "ASC"]],
          required: false,
        },
      ],
    });

    if (!returnOrder) {
      return res.status(404).json({ success: false, message: "Return order not found" });
    }

    return res.status(200).json({ success: true, data: returnOrder });
  } catch (error) {
    console.error("getReturnById error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch return order" });
  }
};

// ─── PUT /returns/:return_id/approve — Approve return ───────
export const approveReturn = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { return_id } = req.params;
    const { admin_remarks, refund_amount, refund_method } = req.body;

    const returnOrder = await ReturnOrder.findByPk(return_id, { transaction: t });
    if (!returnOrder) {
      await t.rollback();
      return res.status(404).json({ success: false, message: "Return order not found" });
    }

    if (returnOrder.status !== "requested") {
      await t.rollback();
      return res.status(400).json({ success: false, message: `Cannot approve a return with status '${returnOrder.status}'` });
    }

    await returnOrder.update(
      {
        status: "approved",
        admin_remarks,
        refund_amount: refund_amount || returnOrder.refund_amount,
        refund_method: refund_method || returnOrder.refund_method,
        approved_by: req.user?.id,
        approved_at: new Date(),
      },
      { transaction: t }
    );

    await addStatusHistory(return_id, "approved", req.user?.id, admin_remarks || "Return approved", t);

    await t.commit();
    return res.status(200).json({ success: true, data: returnOrder });
  } catch (error) {
    await t.rollback();
    console.error("approveReturn error:", error);
    return res.status(500).json({ success: false, message: "Failed to approve return" });
  }
};

// ─── PUT /returns/:return_id/reject — Reject return ─────────
export const rejectReturn = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { return_id } = req.params;
    const { rejected_reason, admin_remarks } = req.body;

    if (!rejected_reason) {
      return res.status(400).json({ success: false, message: "rejected_reason is required" });
    }

    const returnOrder = await ReturnOrder.findByPk(return_id, { transaction: t });
    if (!returnOrder) {
      await t.rollback();
      return res.status(404).json({ success: false, message: "Return order not found" });
    }

    if (returnOrder.status !== "requested") {
      await t.rollback();
      return res.status(400).json({ success: false, message: `Cannot reject a return with status '${returnOrder.status}'` });
    }

    await returnOrder.update(
      {
        status: "rejected",
        rejected_reason,
        admin_remarks,
      },
      { transaction: t }
    );

    await addStatusHistory(return_id, "rejected", req.user?.id, rejected_reason, t);

    await t.commit();
    return res.status(200).json({ success: true, data: returnOrder });
  } catch (error) {
    await t.rollback();
    console.error("rejectReturn error:", error);
    return res.status(500).json({ success: false, message: "Failed to reject return" });
  }
};

// ─── PUT /returns/:return_id/status — Update return status ──
export const updateReturnStatus = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { return_id } = req.params;
    const { status, remarks, return_awb, return_courier, return_tracking_url, inspection_notes } = req.body;

    if (!status) {
      return res.status(400).json({ success: false, message: "status is required" });
    }

    const validStatuses = [
      "requested", "approved", "rejected", "pickup_scheduled", "picked_up",
      "in_transit", "received", "inspected", "refund_initiated", "refund_completed",
      "exchange_initiated", "exchange_shipped", "closed", "cancelled",
    ];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Invalid status. Must be one of: ${validStatuses.join(", ")}` });
    }

    const returnOrder = await ReturnOrder.findByPk(return_id, { transaction: t });
    if (!returnOrder) {
      await t.rollback();
      return res.status(404).json({ success: false, message: "Return order not found" });
    }

    const updateData = { status };
    if (return_awb) updateData.return_awb = return_awb;
    if (return_courier) updateData.return_courier = return_courier;
    if (return_tracking_url) updateData.return_tracking_url = return_tracking_url;
    if (inspection_notes) updateData.inspection_notes = inspection_notes;

    await returnOrder.update(updateData, { transaction: t });

    await addStatusHistory(return_id, status, req.user?.id, remarks, t);

    await t.commit();
    return res.status(200).json({ success: true, data: returnOrder });
  } catch (error) {
    await t.rollback();
    console.error("updateReturnStatus error:", error);
    return res.status(500).json({ success: false, message: "Failed to update return status" });
  }
};

// ─── PUT /returns/:return_id/refund — Process refund ────────
export const processRefund = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { return_id } = req.params;
    const { refund_amount, refund_method, remarks } = req.body;

    if (!refund_amount) {
      return res.status(400).json({ success: false, message: "refund_amount is required" });
    }

    const returnOrder = await ReturnOrder.findByPk(return_id, { transaction: t });
    if (!returnOrder) {
      await t.rollback();
      return res.status(404).json({ success: false, message: "Return order not found" });
    }

    if (!["approved", "received", "inspected"].includes(returnOrder.status)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: "Return must be approved/received/inspected before processing refund" });
    }

    await returnOrder.update(
      {
        status: "refund_initiated",
        refund_amount,
        refund_method: refund_method || returnOrder.refund_method,
        refund_status: "processing",
      },
      { transaction: t }
    );

    await addStatusHistory(return_id, "refund_initiated", req.user?.id, remarks || "Refund processing initiated", t);

    await t.commit();
    return res.status(200).json({ success: true, data: returnOrder });
  } catch (error) {
    await t.rollback();
    console.error("processRefund error:", error);
    return res.status(500).json({ success: false, message: "Failed to process refund" });
  }
};

// ─── PUT /returns/:return_id/refund-complete — Complete refund
export const completeRefund = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { return_id } = req.params;
    const { remarks } = req.body;

    const returnOrder = await ReturnOrder.findByPk(return_id, { transaction: t });
    if (!returnOrder) {
      await t.rollback();
      return res.status(404).json({ success: false, message: "Return order not found" });
    }

    if (returnOrder.status !== "refund_initiated") {
      await t.rollback();
      return res.status(400).json({ success: false, message: "Refund must be initiated before completing" });
    }

    await returnOrder.update(
      {
        status: "refund_completed",
        refund_status: "completed",
        refund_processed_at: new Date(),
      },
      { transaction: t }
    );

    await addStatusHistory(return_id, "refund_completed", req.user?.id, remarks || "Refund completed", t);

    await t.commit();
    return res.status(200).json({ success: true, data: returnOrder });
  } catch (error) {
    await t.rollback();
    console.error("completeRefund error:", error);
    return res.status(500).json({ success: false, message: "Failed to complete refund" });
  }
};

// ─── PUT /returns/:return_id/cancel — Cancel return ─────────
export const cancelReturn = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { return_id } = req.params;
    const { remarks } = req.body;

    const returnOrder = await ReturnOrder.findByPk(return_id, { transaction: t });
    if (!returnOrder) {
      await t.rollback();
      return res.status(404).json({ success: false, message: "Return order not found" });
    }

    const nonCancellable = ["refund_completed", "closed", "cancelled"];
    if (nonCancellable.includes(returnOrder.status)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: `Cannot cancel a return with status '${returnOrder.status}'` });
    }

    await returnOrder.update(
      { status: "cancelled", refund_status: returnOrder.refund_status === "processing" ? "failed" : returnOrder.refund_status },
      { transaction: t }
    );

    await addStatusHistory(return_id, "cancelled", req.user?.id, remarks || "Return cancelled", t);

    await t.commit();
    return res.status(200).json({ success: true, data: returnOrder });
  } catch (error) {
    await t.rollback();
    console.error("cancelReturn error:", error);
    return res.status(500).json({ success: false, message: "Failed to cancel return" });
  }
};
