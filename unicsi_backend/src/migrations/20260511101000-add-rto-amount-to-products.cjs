'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('products');
    if (!tableDesc.rto_amount) {
      await queryInterface.addColumn('products', 'rto_amount', {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
        defaultValue: 0,
      });
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('products');
    if (tableDesc.rto_amount) {
      await queryInterface.removeColumn('products', 'rto_amount');
    }
  },
};
