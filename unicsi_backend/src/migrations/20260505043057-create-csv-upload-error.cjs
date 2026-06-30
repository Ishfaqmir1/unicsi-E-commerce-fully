'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('CsvUploadErrors', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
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

      total_rows: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },

      error_count: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },

      rows_with_errors: {
        type: Sequelize.JSON,
        allowNull: false,
      },

      error_csv_content: {
        type: Sequelize.TEXT,
        allowNull: false,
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
    await queryInterface.dropTable('CsvUploadErrors');
  },
};