

import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const Warehouse = sequelize.define("warehouses", {
  warehouse_id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },

  supplier_id: {
    type: DataTypes.UUID,
    allowNull: false,
  },

  name: DataTypes.STRING,
  city: DataTypes.STRING,
  state: DataTypes.STRING,
  country: DataTypes.STRING,
  pincode: DataTypes.STRING,
  address: DataTypes.STRING,
  warehouse_code : DataTypes.STRING,
  velocity_warehouse_id: DataTypes.STRING,

  is_active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  is_deleted: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
}, {
  timestamps: true,
  underscored: true,
});

