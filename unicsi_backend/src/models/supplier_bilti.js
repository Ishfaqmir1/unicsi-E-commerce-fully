import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const SupplierBilti = sequelize.define("supplier_bilti", {
    biltiId: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },

    supplier_id: {
        type: DataTypes.UUID,
        allowNull: false,
    },

    order_id: {
        type: DataTypes.UUID,
        allowNull: false,
    },

    bilti_number: {
        type: DataTypes.STRING,
        allowNull: false,
    },

    bilti_image_url: {
        type: DataTypes.STRING,
        allowNull: true,
    },

    status: {
        type: DataTypes.ENUM("pending", "verified", "rejected"),
        defaultValue: "pending",
    },

    reason: {
        type: DataTypes.STRING,
        allowNull: true,
    },
}, {
    timestamps: true,
    underscored: true,
});