// models/OrderItem.js
import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import { ShopifyOrder } from "./shopify_orders.js";
import { Product } from "./product.js";



export const ShopifyOrderItem = sequelize.define(
  "shopify_order_items",
  {
    item_id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    order_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: ShopifyOrder, key: "order_id" },
      onDelete: "CASCADE",
    },
    supplier_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: "suppliers", key: "supplier_id" },
    },
    product_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: Product, key: "product_id" },
    },

    shopify_line_item_id: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    shopify_variant_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    supplier_sku: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    sku: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    title: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    variant_title: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    price: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
    },
    cost_price: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      comment: "Supplier cost price per unit",
    },
  },
  {
    timestamps: true,
    underscored: true,
    indexes: [
      { fields: ["order_id"] },
      { fields: ["supplier_id", "order_id"] },
      { fields: ["product_id"] },
      { fields: ["sku"] },
      { fields: ["order_id", "shopify_line_item_id"] },
    ],
  }
);

export default ShopifyOrderItem;
