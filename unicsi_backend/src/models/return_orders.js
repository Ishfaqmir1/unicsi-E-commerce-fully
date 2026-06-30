import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const ReturnOrder = sequelize.define(
  "return_orders",
  {
    return_id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },

    order_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: "shopify_orders", key: "order_id" },
    },

    order_item_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: "shopify_order_items", key: "item_id" },
    },

    dropshipper_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: "Users", key: "user_id" },
    },

    supplier_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: "suppliers", key: "supplier_id" },
    },

    return_type: {
      type: DataTypes.ENUM("return", "exchange", "refund"),
      allowNull: false,
      defaultValue: "return",
    },

    reason: {
      type: DataTypes.ENUM(
        "defective",
        "wrong_item",
        "not_as_described",
        "damaged_in_transit",
        "size_issue",
        "quality_issue",
        "customer_changed_mind",
        "other"
      ),
      allowNull: false,
    },

    reason_details: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    status: {
      type: DataTypes.ENUM(
        "requested",
        "approved",
        "rejected",
        "pickup_scheduled",
        "picked_up",
        "in_transit",
        "received",
        "inspected",
        "refund_initiated",
        "refund_completed",
        "exchange_initiated",
        "exchange_shipped",
        "closed",
        "cancelled"
      ),
      allowNull: false,
      defaultValue: "requested",
    },

    quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },

    refund_amount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
    },

    refund_status: {
      type: DataTypes.ENUM("pending", "processing", "completed", "failed"),
      allowNull: true,
      defaultValue: "pending",
    },

    refund_method: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "e.g. original_payment, wallet, bank_transfer",
    },

    refund_processed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },

    return_awb: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "AWB for return shipment",
    },

    return_courier: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    return_tracking_url: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    pickup_address: {
      type: DataTypes.JSONB,
      allowNull: true,
    },

    images: {
      type: DataTypes.JSONB,
      allowNull: true,
      comment: "Array of image URLs uploaded by customer as proof",
    },

    admin_remarks: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    inspection_notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    approved_by: {
      type: DataTypes.UUID,
      allowNull: true,
    },

    approved_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },

    rejected_reason: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    timestamps: true,
    underscored: true,
    indexes: [
      { fields: ["dropshipper_id", "created_at"] },
      { fields: ["supplier_id", "created_at"] },
      { fields: ["status", "created_at"] },
    ],
  }
);
