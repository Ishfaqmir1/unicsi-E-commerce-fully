// models/ShopifyWebhook.js
import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import { User } from "./User.js";

export const ShopifyWebhook = sequelize.define(
  "shopify_webhooks",
  {
    webhook_record_id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: User, key: "user_id" },
    },
    shop: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    topic: {
      type: DataTypes.STRING,   // "orders/create"
      allowNull: false,
    },
    webhook_id: {
      type: DataTypes.STRING,   // Shopify's webhook ID
      allowNull: false,
    },
    address: {
      type: DataTypes.TEXT,     // your endpoint URL
      allowNull: false,
    },
    is_active: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
  },
  {
    timestamps: true,
    underscored: true,
    indexes: [
      {
        unique: true,
        fields: ["shop", "topic"],   // one webhook per topic per shop
      },
    ],
  }
);

export default ShopifyWebhook;