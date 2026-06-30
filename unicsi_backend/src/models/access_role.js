import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import { normalizePages } from "../utils/rbac.js";

export const AccessRole = sequelize.define(
  "access_roles",
  {
    role_id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    type: {
      type: DataTypes.ENUM("PREDEFINED", "CUSTOM"),
      allowNull: false,
      defaultValue: "CUSTOM",
    },
    pages: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: [],
      field: 'permissions',   // DB column is 'permissions'; exposed as 'pages' in JS
    },
    is_system: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    status: {
      type: DataTypes.ENUM("ACTIVE", "INACTIVE"),
      allowNull: false,
      defaultValue: "ACTIVE",
    },
  },
  {
    indexes: [{ unique: true, fields: ["name"] }],
  },
);

export default AccessRole;
