import { NdrCase, ShopifyOrderItem, ShopifyOrder } from "../models/index.js";
import { Op } from "sequelize";

// ─── List NDR Cases ───────────────────────────────────────────────────────────
export const listNdrCases = async (query = {}) => {
  try {
    const { status, page = 1, limit = 50 } = query;
    const where = {};
    if (status) where.status = status;

    const offset = (page - 1) * limit;
    const { rows, count } = await NdrCase.findAndCountAll({
      where,
      include: [
        {
          model: ShopifyOrderItem,
          as: "order_item",
          include: [{ model: ShopifyOrder, as: "shopify_order" }],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: Number(limit),
      offset,
    });

    return {
      success: true,
      data: rows,
      pagination: { total: count, page: Number(page), limit: Number(limit) },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// ─── Get NDR by ID ────────────────────────────────────────────────────────────
export const getNdrById = async (ndr_id) => {
  try {
    const ndr = await NdrCase.findByPk(ndr_id, {
      include: [
        {
          model: ShopifyOrderItem,
          as: "order_item",
          include: [{ model: ShopifyOrder, as: "shopify_order" }],
        },
      ],
    });
    if (!ndr) return { success: false, error: "NDR case not found" };
    return { success: true, data: ndr };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// ─── Create NDR Case ──────────────────────────────────────────────────────────
export const createNdrCase = async (body) => {
  try {
    const { order_item_id, awb, reason, remarks } = body;

    if (!order_item_id || !reason) {
      return { success: false, error: "order_item_id and reason are required" };
    }

    const item = await ShopifyOrderItem.findOne({ where: { item_id: order_item_id } });
    if (!item) return { success: false, error: "Order item not found" };

    const existing = await NdrCase.findOne({
      where: { order_item_id, status: { [Op.notIn]: ["closed", "rto"] } },
    });
    if (existing) {
      return { success: false, error: "An active NDR case already exists for this item" };
    }

    const ndr = await NdrCase.create({
      order_item_id,
      awb: awb || null,
      reason,
      remarks: remarks || null,
      status: "created",
    });

    return { success: true, data: ndr };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// ─── Update NDR Case ──────────────────────────────────────────────────────────
export const updateNdrCase = async (ndr_id, body) => {
  try {
    const ndr = await NdrCase.findByPk(ndr_id);
    if (!ndr) return { success: false, error: "NDR case not found" };

    const { status, customer_response, remarks, next_action_at } = body;

    if (status) ndr.status = status;
    if (customer_response) ndr.customer_response = customer_response;
    if (remarks !== undefined) ndr.remarks = remarks;
    if (next_action_at !== undefined) ndr.next_action_at = next_action_at;

    await ndr.save();
    return { success: true, data: ndr };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// ─── Get NDR Cases by AWB ─────────────────────────────────────────────────────
export const getNdrByAwb = async (awb) => {
  try {
    const cases = await NdrCase.findAll({
      where: { awb },
      include: [
        {
          model: ShopifyOrderItem,
          as: "order_item",
          include: [{ model: ShopifyOrder, as: "shopify_order" }],
        },
      ],
      order: [["createdAt", "DESC"]],
    });
    return { success: true, data: cases };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// ─── Get NDR Cases by Order ───────────────────────────────────────────────────
export const getNdrByOrderId = async (order_id) => {
  try {
    const items = await ShopifyOrderItem.findAll({
      where: { order_id },
      include: [{ model: NdrCase, as: "ndr_cases" }],
    });
    const cases = items.flatMap((i) => i.ndr_cases || []);
    return { success: true, data: cases };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

// ─── NDR Stats ────────────────────────────────────────────────────────────────
export const getNdrStats = async () => {
  try {
    const all = await NdrCase.count();
    const created = await NdrCase.count({ where: { status: "created" } });
    const action_pending = await NdrCase.count({ where: { status: "action_pending" } });
    const reattempt = await NdrCase.count({ where: { status: "reattempt" } });
    const rto = await NdrCase.count({ where: { status: "rto" } });
    const closed = await NdrCase.count({ where: { status: "closed" } });

    return {
      success: true,
      data: { total: all, created, action_pending, reattempt, rto, closed },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
};
