import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

// Tracks all bulk CSV uploads - both successful and failed
export const BulkUploadHistory = sequelize.define(
  "BulkUploadHistory",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    supplier_id: {
      type: DataTypes.STRING,
      allowNull: true, // nullable for backward compatibility with old records
      comment: "Supplier who uploaded this CSV",
    },
    file_name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    uploaded_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    status: {
      type: DataTypes.ENUM("SUCCESS", "FAILED"),
      allowNull: false,
      defaultValue: "SUCCESS",
    },
    total_rows: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    success_count: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 0,
    },
    error_count: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 0,
    },
    // For success uploads: the count of inserted records
    // For failed uploads: JSON array of all rows with error messages
    data: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    // CSV file content (downloadable for both success and error cases)
    csv_content: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    error_message: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    tableName: "BulkUploadHistory",
    timestamps: true,
    underscored: true,
    indexes: [
      { fields: ["supplier_id", "uploaded_at"] },
      { fields: ["status", "uploaded_at"] },
    ],
  },
);

