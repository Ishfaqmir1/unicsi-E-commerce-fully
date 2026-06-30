'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {

    // =========================
    // Get existing table structure
    // =========================

    const tableDescription = await queryInterface.describeTable('shopify_orders');

    // =========================
    // Add missing store_id column
    // =========================

    if (!tableDescription.store_id) {
      await queryInterface.addColumn('shopify_orders', 'store_id', {
        type: Sequelize.UUID,
        allowNull: true,
        references: {
          model: 'shopify_stores',
          key: 'storeId',
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      });
    }

    // =========================
    // Add fulfillment_status column
    // =========================

    if (!tableDescription.fulfillment_status) {
      await queryInterface.addColumn('shopify_orders', 'fulfillment_status', {
        type: Sequelize.STRING,
        allowNull: true,
        defaultValue: 'unfulfilled',
      });
    }

    // =========================
    // Add shopify_raw_payload column
    // =========================

    if (!tableDescription.shopify_raw_payload) {
      await queryInterface.addColumn('shopify_orders', 'shopify_raw_payload', {
        type: Sequelize.JSONB,
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {

    await queryInterface.removeColumn('shopify_orders', 'store_id');

    await queryInterface.removeColumn('shopify_orders', 'fulfillment_status');

    await queryInterface.removeColumn('shopify_orders', 'shopify_raw_payload');
  }
};