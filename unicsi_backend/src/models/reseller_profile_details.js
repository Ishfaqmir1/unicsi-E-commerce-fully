import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const reseller_profile_details = sequelize.define(
  "reseller_profile_details",
  {
    reseller_profile_info_id: {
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
    address_line1: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    address_line2: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    pincode: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    city: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    state: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
  },
  {
    timestamps: true,
    underscored: true,
  },
);

