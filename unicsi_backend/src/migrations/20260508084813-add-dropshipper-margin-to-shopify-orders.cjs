'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('shopify_orders');
    if (!tableDesc.dropshipper_margin) {
      await queryInterface.addColumn('shopify_orders', 'dropshipper_margin', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
        defaultValue: null,
        comment: 'Dropshipper margin on this order (Selling Price - Base Price)',
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('shopify_orders', 'dropshipper_margin');
  },
};
