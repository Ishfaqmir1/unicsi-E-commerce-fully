import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import { User } from "./User.js";

export const AdminActivityLog = sequelize.define(
  "admin_activity_logs",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    actor_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: 'user_id'
      }
    },
    action_type: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    target_type: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    target_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    reason: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    metadata: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: {},
    },
    ip_address: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    session_id: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    result: {
      type: DataTypes.ENUM("SUCCESS", "FAILED", "PENDING"),
      allowNull: false,
      defaultValue: "SUCCESS",
    },
  },
  {
    updatedAt: false, // Append-only log, no updates
    indexes: [
      { fields: ["actor_id"] },
      { fields: ["action_type"] },
      { fields: ["createdAt"] },
    ],
  }
);

// Setup association
User.hasMany(AdminActivityLog, { foreignKey: 'actor_id', as: 'activityLogs' });
AdminActivityLog.belongsTo(User, { foreignKey: 'actor_id', as: 'actor' });

export default AdminActivityLog;
