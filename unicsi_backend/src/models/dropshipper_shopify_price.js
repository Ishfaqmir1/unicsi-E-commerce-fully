import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import { User } from "./User.js";
import { Product } from "./product.js";

const DropshipperShopifyPrice = sequelize.define(
  "DropshipperShopifyPrice",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },

    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "user_id",
      },
    },

    store_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "shopify_stores",
        key: "storeId",
      },
    },

    shopify_product_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    product_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: Product,
        key: "product_id",
      },
    },

    shopify_product_mrp: {
      type: DataTypes.FLOAT,
      allowNull: false,
      defaultValue: 0,
    },
  },
  {
    tableName: "DropshipperShopifyPrices",

    timestamps: true,

    createdAt: "created_at",
    updatedAt: "updated_at",

    indexes: [
      { fields: ["user_id", "product_id"] },
      { fields: ["user_id", "shopify_product_id"] },
      { fields: ["user_id", "store_id"] },
      { fields: ["store_id", "shopify_product_id"] },
    ],
  },
);

export default DropshipperShopifyPrice;