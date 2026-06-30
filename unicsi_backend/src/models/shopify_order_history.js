// models/OrderStatusHistory.js
import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const ShopifyOrderStatusHistory = sequelize.define(
  "shopify_order_status_history",
  {
    historyId: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    orderId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: "shopify_orders", key: "order_id" },
      onDelete: "CASCADE",
    },
    status: {
      type: DataTypes.ENUM(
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
        "refunded"
      ),
      allowNull: false,
    },
    note: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    changed_at: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    timestamps: false,
    underscored: true,
    indexes: [
      { fields: ["orderId", "changed_at"] },
    ],
  }
);

export default ShopifyOrderStatusHistory;
