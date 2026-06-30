import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";
import { User } from "./User.js";

export const ShopifyProduct = sequelize.define("shopify_product", {
    shopify_product_id: {
        type: DataTypes.BIGINT,
        allowNull: false,
        primaryKey: true,        // composite PK part 1
    },
    user_id: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true,        // composite PK part 2
        references: { model: User, key: "user_id" }
    },
    title:                DataTypes.STRING,
    body_html:            DataTypes.TEXT,
    vendor:               DataTypes.STRING,
    product_type:         DataTypes.STRING,
    handle:               DataTypes.STRING,
    status:               DataTypes.STRING,
    tags:                 DataTypes.TEXT,
    published_scope:      DataTypes.STRING,
    shopify_created_at:   DataTypes.DATE,   // renamed — avoids Sequelize conflict
    shopify_updated_at:   DataTypes.DATE,   // renamed — avoids Sequelize conflict
    published_at:         DataTypes.DATE,
    admin_graphql_api_id: DataTypes.STRING,
    variants:             DataTypes.JSON,
    options:              DataTypes.JSON,
    images:               DataTypes.JSON,
    image:                DataTypes.JSON,
    raw_data:             DataTypes.JSON,
}, {
    timestamps: false,           // we manage timestamps manually from Shopify data
    indexes: [
        { fields: ["user_id", "shopify_updated_at"] },
        { fields: ["user_id", "status", "shopify_updated_at"] },
    ],
});
