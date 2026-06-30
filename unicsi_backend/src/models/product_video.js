import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import { Product } from "./index.js";

export const ProductVideo = sequelize.define("product_videos", {
    video_id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        allowNull: false,
        primaryKey: true
    },
    product_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: Product, key: "product_id" }
    },
    video_url: {
        type: DataTypes.STRING,
        allowNull: false
    },
    video_type: {
        type: DataTypes.STRING,
        allowNull: false
    },
}, {
    timestamps: false
});