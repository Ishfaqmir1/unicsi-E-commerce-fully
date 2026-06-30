'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {

    const table = await queryInterface.describeTable('BulkOrderUploads');

    // old wrong column
    if (table.external__order_id) {

      // rename to correct column
      await queryInterface.renameColumn(
        'BulkOrderUploads',
        'external__order_id',
        'external_order_id'
      );
    }

    // if correct column already exists, skip
  },

  async down(queryInterface, Sequelize) {

    const table = await queryInterface.describeTable('BulkOrderUploads');

    if (table.external_order_id) {
      await queryInterface.renameColumn(
        'BulkOrderUploads',
        'external_order_id',
        'external__order_id'
      );
    }
  }
};