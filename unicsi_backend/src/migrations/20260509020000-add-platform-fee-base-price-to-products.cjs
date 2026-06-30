'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable('products');

    if (!tableDescription.platform_fee) {
      await queryInterface.addColumn('products', 'platform_fee', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
        defaultValue: null,
      });
    }

    if (!tableDescription.base_price) {
      await queryInterface.addColumn('products', 'base_price', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const tableDescription = await queryInterface.describeTable('products');

    if (tableDescription.base_price) {
      await queryInterface.removeColumn('products', 'base_price');
    }

    if (tableDescription.platform_fee) {
      await queryInterface.removeColumn('products', 'platform_fee');
    }
  },
};