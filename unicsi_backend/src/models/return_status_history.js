import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const ReturnStatusHistory = sequelize.define(
  "return_status_history",
  {
    history_id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },

    return_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: "return_orders", key: "return_id" },
    },

    status: {
      type: DataTypes.STRING,
      allowNull: false,
    },

    remarks: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    changed_by: {
      type: DataTypes.UUID,
      allowNull: true,
      comment: "User ID who changed the status",
    },

    changed_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    timestamps: false,
    indexes: [
      { fields: ["return_id", "changed_at"] },
    ],
  }
);
