'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = 'BulkOrderUploads';
    const columns = [
      { name: 'assigned_date_time', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'applied_weight', type: Sequelize.DECIMAL(8, 3), allowNull: true, defaultValue: null },
      { name: 'shipping_charges', type: Sequelize.DECIMAL(10, 2), allowNull: true, defaultValue: null },
      { name: 'cod_charges', type: Sequelize.DECIMAL(10, 2), allowNull: true, defaultValue: null },
      { name: 'rto_charges', type: Sequelize.DECIMAL(10, 2), allowNull: true, defaultValue: null },
      { name: 'manifest_url', type: Sequelize.TEXT, allowNull: true, defaultValue: null },
      { name: 'routing_code', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'rto_routing_code', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'pickup_token_number', type: Sequelize.STRING, allowNull: true, defaultValue: null },
    ];

    for (const col of columns) {
      const exists = await queryInterface.describeTable(table).then(
        (desc) => !!desc[col.name]
      ).catch(() => false);
      if (!exists) {
        await queryInterface.addColumn(table, col.name, {
          type: col.type,
          allowNull: col.allowNull,
          defaultValue: col.defaultValue,
        });
      }
    }
  },

  async down(queryInterface) {
    const table = 'BulkOrderUploads';
    const columns = [
      'assigned_date_time', 'applied_weight', 'shipping_charges',
      'cod_charges', 'rto_charges', 'manifest_url', 'routing_code',
      'rto_routing_code', 'pickup_token_number',
    ];

    for (const col of columns) {
      const exists = await queryInterface.describeTable(table).then(
        (desc) => !!desc[col]
      ).catch(() => false);
      if (exists) {
        await queryInterface.removeColumn(table, col);
      }
    }
  }
};
