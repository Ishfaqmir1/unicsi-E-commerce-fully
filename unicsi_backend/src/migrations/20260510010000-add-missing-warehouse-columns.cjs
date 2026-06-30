'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('warehouses');

    if (!tableDesc.country) {
      await queryInterface.addColumn('warehouses', 'country', {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }

    if (!tableDesc.warehouse_code) {
      await queryInterface.addColumn('warehouses', 'warehouse_code', {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }

    if (!tableDesc.velocity_warehouse_id) {
      await queryInterface.addColumn('warehouses', 'velocity_warehouse_id', {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }

    if (!tableDesc.is_deleted) {
      await queryInterface.addColumn('warehouses', 'is_deleted', {
        type: Sequelize.BOOLEAN,
        allowNull: true,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('warehouses', 'country');
    await queryInterface.removeColumn('warehouses', 'warehouse_code');
    await queryInterface.removeColumn('warehouses', 'velocity_warehouse_id');
    await queryInterface.removeColumn('warehouses', 'is_deleted');
  },
};
