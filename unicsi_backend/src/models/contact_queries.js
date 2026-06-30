import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const ContactQuery = sequelize.define(
  "contact_queries",
  {
    query_id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    first_name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    last_name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    mobile: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        isEmail: true,
      },
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    status: {
      type: DataTypes.ENUM("NEW", "CONTACTED", "CLOSED"),
      allowNull: false,
      defaultValue: "NEW",
    },
    admin_notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    timestamps: true,
    underscored: true,
    indexes: [
      { fields: ["status", "created_at"] },
      { fields: ["email"] },
      { fields: ["mobile"] },
    ],
  },
);
