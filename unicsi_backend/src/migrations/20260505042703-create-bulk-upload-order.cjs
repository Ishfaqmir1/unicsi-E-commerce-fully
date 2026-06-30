'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('BulkOrderUploads', {
      order_id: {
        type: Sequelize.UUID,
        primaryKey: true,
        defaultValue: Sequelize.UUIDV4,
      },

      external_OrderId: {
        type: Sequelize.STRING,
        allowNull: false,
      },

      // Product
      product_name: { type: Sequelize.STRING, allowNull: false },
      product_sku_id: { type: Sequelize.STRING, allowNull: false },
      product_quantity: { type: Sequelize.INTEGER, allowNull: false },
      product_price: { type: Sequelize.DECIMAL(10, 2), allowNull: false },
      product_tax_rate: { type: Sequelize.DECIMAL(5, 2), allowNull: false },
      product_hsn_code: { type: Sequelize.STRING },
      product_discount: {
        type: Sequelize.DECIMAL(10, 2),
        defaultValue: 0,
      },

      supplier_id: {
        type: Sequelize.UUID,
        allowNull: true,
      },

      // Payment
      payment_method: {
        type: Sequelize.ENUM('Prepaid', 'COD'),
        allowNull: false,
      },
      cod_amount: {
        type: Sequelize.DECIMAL(10, 2),
        defaultValue: 0,
      },

      // Customer
      customer_name: { type: Sequelize.STRING, allowNull: false },
      customer_email: { type: Sequelize.STRING },
      customer_mobile_no: { type: Sequelize.STRING, allowNull: false },
      customer_alternate_no: { type: Sequelize.STRING },
      address_line_1: { type: Sequelize.STRING, allowNull: false },
      address_line_2: { type: Sequelize.STRING },
      customer_pincode: { type: Sequelize.STRING, allowNull: false },
      customer_city: { type: Sequelize.STRING },
      customer_state: { type: Sequelize.STRING },

      // Package
      package_id: { type: Sequelize.STRING },
      package_length_cm: { type: Sequelize.DECIMAL(8, 2) },
      package_width_cm: { type: Sequelize.DECIMAL(8, 2) },
      package_height_cm: { type: Sequelize.DECIMAL(8, 2) },
      package_weight_kg: {
        type: Sequelize.DECIMAL(8, 3),
        allowNull: false,
      },

      // Warehouse
      warehouse_id: { type: Sequelize.STRING, allowNull: false },
      rto_warehouse_id: { type: Sequelize.STRING },
      e_waybill_number: { type: Sequelize.STRING },

      // Tracking / Logistics
      awb_code: { type: Sequelize.STRING },
      tracking_number: { type: Sequelize.STRING },
      tracking_carrier: { type: Sequelize.STRING },
      tracking_url: { type: Sequelize.STRING },
      velocity_order_id: { type: Sequelize.STRING },
      shipment_id: { type: Sequelize.STRING },
      courier_company_id: { type: Sequelize.STRING },
      assigned_date_time: { type: Sequelize.STRING },
      applied_weight: { type: Sequelize.DECIMAL(8, 3) },
      shipping_charges: { type: Sequelize.DECIMAL(10, 2) },
      cod_charges: { type: Sequelize.DECIMAL(10, 2) },
      rto_charges: { type: Sequelize.DECIMAL(10, 2) },
      label_url: { type: Sequelize.TEXT },
      manifest_url: { type: Sequelize.TEXT },
      routing_code: { type: Sequelize.STRING },
      rto_routing_code: { type: Sequelize.STRING },
      pickup_token_number: { type: Sequelize.STRING },
      status: { type: Sequelize.STRING },
      dropshipper_order_status: { type: Sequelize.STRING },

      created_at: {
        type: Sequelize.DATE,
      },
      updated_at: {
        type: Sequelize.DATE,
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('BulkOrderUploads');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_BulkOrderUploads_payment_method";');
  },
};