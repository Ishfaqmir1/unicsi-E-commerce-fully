import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const Notification = sequelize.define(
  "notifications",
  {
    notification_id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },

    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
    },

    user_type: {
      type: DataTypes.ENUM("SUPPLIER", "RESELLER", "ADMIN"),
      allowNull: false,
    },

    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },

    message: {
      type: DataTypes.TEXT,
      allowNull: false,
    },

    type: {
      type: DataTypes.ENUM(
        "ORDER",
        "PAYMENT",
        "PRODUCT",
        "RETURN",
        "NDR",
        "SYSTEM",
        "KYC",
        "SHIPPING"
      ),
      allowNull: false,
      defaultValue: "SYSTEM",
    },

    reference_id: {
      type: DataTypes.UUID,
      allowNull: true,
    },

    reference_type: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    is_read: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },

    read_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    tableName: "notifications",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    indexes: [
      { fields: ["user_id", "user_type"] },
      { fields: ["user_id", "is_read", "created_at"] },
      { fields: ["is_read"] },
      { fields: ["created_at"] },
    ],
  }
);

