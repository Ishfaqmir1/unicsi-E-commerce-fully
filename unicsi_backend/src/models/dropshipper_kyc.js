import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const DropshipperKyc = sequelize.define(
  "dropshipper_kyc",
  {
    id: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey: true,
      defaultValue: DataTypes.UUIDV4,
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
    },
    status: {
      type: DataTypes.ENUM("pending", "verified", "rejected"),
      allowNull: false,
      defaultValue: "pending",
    },
    rejection_reason: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    submitted_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    reviewed_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    reviewed_by: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
  },
  {
    timestamps: true,
    underscored: true,
    indexes: [
      { fields: ["status", "submitted_at"] },
    ],
  },
);

