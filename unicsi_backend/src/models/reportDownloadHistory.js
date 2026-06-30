import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const ReportDownloadHistory = sequelize.define(
  "ReportDownloadHistory",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    supplier_id: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    report_type: {
      type: DataTypes.ENUM("sales", "gst", "aggregated"),
      allowNull: false,
    },
    start_date: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    end_date: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    file_name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    downloaded_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    tableName: "report_download_history",
    timestamps: true,
    underscored: true,
  }
);

export default ReportDownloadHistory;
