import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

// Stores the full record of each failed CSV upload batch
export const CsvUploadError = sequelize.define("CsvUploadError", {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  file_name: {
    type: DataTypes.STRING,
    allowNull: false, // original uploaded filename
  },
  uploaded_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
  total_rows: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  error_count: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  // JSON array of all rows, each row has original fields + an "Error" field
  rows_with_errors: {
    type: DataTypes.JSON,
    allowNull: false,
  },
  // The generated error CSV stored as text (downloadable)
  error_csv_content: {
    type: DataTypes.TEXT("long"),
    allowNull: false,
  },
}, {
  indexes: [
    { fields: ["uploaded_at"] },
  ],
});



// CsvUploadError.sync({alter:true})
