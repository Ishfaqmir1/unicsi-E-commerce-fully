import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

export const BulkOrderUpload = sequelize.define("BulkOrderUpload", {
  order_id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },

  external_order_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },

  // ─── Product Details ───────────────────────────────────────────────────────

  product_name: {
    type: DataTypes.STRING,
    allowNull: false, // *required
  },
  product_sku_id: {
    type: DataTypes.STRING,
    allowNull: false, // *required
  },
  product_quantity: {
    type: DataTypes.INTEGER,
    allowNull: false, // *required
  },
  product_price: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false, // *required
  },
  product_tax_rate: {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: false, // *required (in %)
  },
  product_hsn_code: {
    type: DataTypes.STRING,
    allowNull: true, // not required
  },
  product_discount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true, // not required
    defaultValue: 0,
  },

  // supplier

  supplier_id: {
    type: DataTypes.UUID,
    allowNull: true,
    defaultValue: null,
  },

  // ─── Order / Payment Details ───────────────────────────────────────────────

  payment_method: {
    type: DataTypes.ENUM("Prepaid", "COD"),
    allowNull: false, // *required
  },
  cod_amount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true, // not required (only relevant for COD)
    defaultValue: 0,
  },

  // ─── Customer Details ──────────────────────────────────────────────────────

  customer_name: {
    type: DataTypes.STRING,
    allowNull: false, // *required
  },
  customer_email: {
    type: DataTypes.STRING,
    allowNull: true, // not required
    validate: {
      isEmail: true,
    },
  },
  customer_mobile_no: {
    type: DataTypes.STRING,
    allowNull: false, // *required
  },
  customer_alternate_no: {
    type: DataTypes.STRING,
    allowNull: true, // not required
  },
  address_line_1: {
    type: DataTypes.STRING,
    allowNull: false, // *required
  },
  address_line_2: {
    type: DataTypes.STRING,
    allowNull: true, // not required
  },
  customer_pincode: {
    type: DataTypes.STRING,
    allowNull: false, // *required
  },
  customer_city: {
    type: DataTypes.STRING,
    allowNull: true, // not required
  },
  customer_state: {
    type: DataTypes.STRING,
    allowNull: true, // not required
  },

  // ─── Package Details ───────────────────────────────────────────────────────

  package_id: {
    type: DataTypes.STRING,
    allowNull: true, // not required
  },
  package_length_cm: {
    type: DataTypes.DECIMAL(8, 2),
    allowNull: true, // not required
  },
  package_width_cm: {
    type: DataTypes.DECIMAL(8, 2),
    allowNull: true, // not required
  },
  package_height_cm: {
    type: DataTypes.DECIMAL(8, 2),
    allowNull: true, // not required
  },
  package_weight_kg: {
    type: DataTypes.DECIMAL(8, 3),
    allowNull: false, // *required
  },

  // ─── Pickup / Warehouse Details ────────────────────────────────────────────

  warehouse_id: {
    type: DataTypes.STRING,
    allowNull: false, // *required
  },
  rto_warehouse_id: {
    type: DataTypes.STRING,
    allowNull: true, // not required
  },
  e_waybill_number: {
    type: DataTypes.STRING,
    allowNull: true, // not required
  },

  // ─── Shipment / Tracking Details ─────────────────────────────────────────

  status: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: "Pending",
  },
  dropshipper_order_status: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  awb_code: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  tracking_number: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  tracking_carrier: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  tracking_url: {
    type: DataTypes.TEXT,
    allowNull: true,
    defaultValue: null,
  },
  label_url: {
    type: DataTypes.TEXT,
    allowNull: true,
    defaultValue: null,
  },
  velocity_order_id: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  shipment_id: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  courier_company_id: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  assigned_date_time: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  applied_weight: {
    type: DataTypes.DECIMAL(8, 3),
    allowNull: true,
    defaultValue: null,
  },
  shipping_charges: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
    defaultValue: null,
  },
  cod_charges: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
    defaultValue: null,
  },
  rto_charges: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
    defaultValue: null,
  },
  manifest_url: {
    type: DataTypes.TEXT,
    allowNull: true,
    defaultValue: null,
  },
  routing_code: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  rto_routing_code: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  pickup_token_number: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
  payment_status: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null,
  },
}, {
  tableName: "BulkOrderUploads",
  timestamps: true,
  createdAt: "created_at",
  updatedAt: "updated_at",
});


// BulkOrderUpload.sync({
//   alter: true,
// });
