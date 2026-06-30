'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('BulkUploadHistory', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
      },

      supplier_id: {
        type: Sequelize.STRING,
        allowNull: true,
        comment: 'Supplier who uploaded this CSV',
      },

      file_name: {
        type: Sequelize.STRING,
        allowNull: false,
      },

      uploaded_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.NOW,
      },

      status: {
        type: Sequelize.ENUM('SUCCESS', 'FAILED'),
        allowNull: false,
        defaultValue: 'SUCCESS',
      },

      total_rows: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },

      success_count: {
        type: Sequelize.INTEGER,
        defaultValue: 0,
      },

      error_count: {
        type: Sequelize.INTEGER,
        defaultValue: 0,
      },

      data: {
        type: Sequelize.JSON,
        allowNull: true,
      },

      csv_content: {
        type: Sequelize.TEXT,
        allowNull: true,
      },

      error_message: {
        type: Sequelize.TEXT,
        allowNull: true,
      },

      created_at: {
        type: Sequelize.DATE,
      },

      updated_at: {
        type: Sequelize.DATE,
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('BulkUploadHistory');
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_BulkUploadHistory_status";'
    );
  },
};