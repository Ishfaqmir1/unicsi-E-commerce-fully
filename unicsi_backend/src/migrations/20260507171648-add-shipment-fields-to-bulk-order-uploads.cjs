'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = 'BulkOrderUploads';
    const columns = [
      { name: 'status', type: Sequelize.STRING, allowNull: true, defaultValue: 'Pending' },
      { name: 'dropshipper_order_status', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'awb_code', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'tracking_number', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'tracking_carrier', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'tracking_url', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'label_url', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'velocity_order_id', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'shipment_id', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'courier_company_id', type: Sequelize.STRING, allowNull: true, defaultValue: null },
      { name: 'payment_status', type: Sequelize.STRING, allowNull: true, defaultValue: null },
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
      'status', 'dropshipper_order_status', 'awb_code', 'tracking_number',
      'tracking_carrier', 'tracking_url', 'label_url', 'velocity_order_id',
      'shipment_id', 'courier_company_id', 'payment_status',
    ];

        for (const col of columns) {
      const exists = await queryInterface.describeTable(table).then(
        (desc) => !!desc[col]
      ).catch(() => false);

      if (exists) {
        await queryInterface.removeColumn(table, col);
      }
    }
  },
};