import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const User = sequelize.define("User", {
  user_id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
    set(value) {
      this.setDataValue(
        "email",
        typeof value === "string" ? value.trim().toLowerCase() : value,
      );
    },
    validate: {
      isEmail: true,
    },
  },
  phone_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  password: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  role: {
    type: DataTypes.ENUM("ADMIN", "SUPPLIER", "RESELLER", "CUSTOMER", "KEY_ACCOUNT_MANAGER"),
    allowNull: false,
  },
  admin_role_id: {
    type: DataTypes.UUID,
    allowNull: true,
  },
  status: {
    type: DataTypes.ENUM("ACTIVE", "INACTIVE"),
    allowNull: false,
    defaultValue: "ACTIVE",
  },
  last_active_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  shopify_store: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  shopify_access_token: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  indexes: [
    { fields: ["role", "status"] },
    { fields: ["admin_role_id", "status"] },
  ],
});
export default User;
