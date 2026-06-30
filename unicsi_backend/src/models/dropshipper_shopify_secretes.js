import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import { User } from "./User.js";

export const dropshipper_shopify_secretes = sequelize.define(
    "dropshipper_shopify_secretes",
    {
        dropshipper_shopify_secretes_id: {
            type: DataTypes.UUID,
            allowNull: false,
            primaryKey: true,
            defaultValue: DataTypes.UUIDV4,
        },
        shopify_client_id: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: "",
        },
        shopify_client_secret: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: "",
        },
        user_id: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: User,
                key: "user_id",
            },
        },
    },
    {
        timestamps: true,
        underscored: true,
        indexes: [
            { fields: ["user_id"] },
        ],
    },
);  
