'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {

    const table = await queryInterface.describeTable("BulkOrderUploads");

    if (!table.created_at) {
      await queryInterface.addColumn("BulkOrderUploads", "created_at", {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }

    if (!table.updated_at) {
      await queryInterface.addColumn("BulkOrderUploads", "updated_at", {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {

    const table = await queryInterface.describeTable("BulkOrderUploads");

    if (table.created_at) {
      await queryInterface.removeColumn("BulkOrderUploads", "created_at");
    }

    if (table.updated_at) {
      await queryInterface.removeColumn("BulkOrderUploads", "updated_at");
    }
  }
};