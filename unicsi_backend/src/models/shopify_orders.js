// models/Order.js
import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const ShopifyOrder = sequelize.define(
  "shopify_orders",
  {
    order_id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },

    // Shopify identifiers
    shopify_order_id: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    shopify_order_number: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    shopify_order_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    shopify_fulfillment_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    shopify_fulfillment_order_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    // Relations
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
    store_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: "shopify_stores", key: "storeId" },
    },
    store_domain: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    fulfillment_status: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: "unfulfilled",
    },
    shopify_raw_payload: {
      type: DataTypes.JSONB,
      allowNull: true,
    },

    // Customer snapshot
    customer_shopify_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    customer_email: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    customer_phone: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    customer_first_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    customer_last_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    // Addresses
    shipping_address: {
      type: DataTypes.JSONB,
      allowNull: true,
    },
    billing_address: {
      type: DataTypes.JSONB,
      allowNull: true,
    },
    shipping_method: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    // Tracking (existing fields)
    tracking_number: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    tracking_carrier: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    tracking_url: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    // NEW: Velocity/Shipment specific fields
    velocity_order_id: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "Velocity API order ID (e.g., ORDBZCZYYTLP4)"
    },
    shipment_id: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "Shipment ID from Velocity"
    },
    courier_company_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    assigned_date_time: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    applied_weight: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
    },
    shipping_charges: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
    },
    cod_charges: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
    },
    rto_charges: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
    },
    label_url: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    manifest_url: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    routing_code: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    rto_routing_code: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    pickup_token_number: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    // Financials
    total_price: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
    },
    // Cost / profit tracking
    cost_price: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      comment: "Sum of supplier cost prices for all items",
    },
    platform_margin: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      comment: "Platform commission on this order",
    },
    supplier_payout: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      comment: "Amount payable to supplier (Transfer Price)",
    },
    dropshipper_margin: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      comment: "Dropshipper margin on this order (Selling Price - Base Price)",
    },
    // Payment
    payment_method: {
      type: DataTypes.ENUM("COD", "Prepaid"),
      allowNull: true,
    },
    payment_status: {
      type: DataTypes.ENUM(
        "pending",
        "cod_collected",
        "remitted",
        "settled",
        "refunded"
      ),
      defaultValue: "pending",
    },
    awb_code: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "Courier AWB number",
    },
    currency: {
      type: DataTypes.STRING(10),
      defaultValue: "INR",
    },
    items_json: {
      type: DataTypes.JSONB,
      allowNull: true,
    },

    note: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    // dropshipper order level status (Pending, Confirmed, Shipped, In_Transit, Closed, Cancelled, Refunded)
    dropshipper_order_status: {
      type: DataTypes.ENUM(
        "Pending",
        "Confirmed",
        "Shipped",
        "In_Transit",
        "Closed",
        "Cancelled",
        "Refunded",
        "Hold"
      ),
      allowNull: false,
      defaultValue: "Pending",
    },

    // Status
    status: {
      type: DataTypes.ENUM(
        "Pending",
        "Dispatched",
        "In_Transit",
        "Delivered",
        "Cancelled",
        "Refunded",
        "Hold"
      ),
      allowNull: false,
      defaultValue: "Pending",
    },
  },
  {
    timestamps: true,
    underscored: true,
    indexes: [
      { fields: ["dropshipper_id", "created_at"] },
      { fields: ["dropshipper_id", "store_id", "created_at"] },
      { fields: ["store_id", "created_at"] },
      { fields: ["dropshipper_id", "dropshipper_order_status", "created_at"] },
      { fields: ["supplier_id", "created_at"] },
      { fields: ["supplier_id", "status", "created_at"] },
      { fields: ["status", "created_at"] },
      { fields: ["payment_status", "created_at"] },
      { fields: ["payment_method", "created_at"] },
      { fields: ["awb_code"] },
      { fields: ["tracking_number"] },
    ],
  }
);

export default ShopifyOrder;
// ShopifyOrder.sync({alter:true})
