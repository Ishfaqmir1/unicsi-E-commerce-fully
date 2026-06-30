'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('contact_queries', {
      query_id: {
        type: Sequelize.UUID,
        allowNull: false,
        primaryKey: true,
        defaultValue: Sequelize.UUIDV4,
      },
      first_name: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      last_name: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      mobile: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      email: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      message: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      status: {
        type: Sequelize.ENUM('NEW', 'CONTACTED', 'CLOSED'),
        allowNull: false,
        defaultValue: 'NEW',
      },
      admin_notes: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn('NOW'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn('NOW'),
      },
    });

    await queryInterface.addIndex('contact_queries', ['status', 'created_at'], {
      name: 'contact_queries_status_created_idx',
    });
    await queryInterface.addIndex('contact_queries', ['email'], {
      name: 'contact_queries_email_idx',
    });
    await queryInterface.addIndex('contact_queries', ['mobile'], {
      name: 'contact_queries_mobile_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('contact_queries', 'contact_queries_mobile_idx');
    await queryInterface.removeIndex('contact_queries', 'contact_queries_email_idx');
    await queryInterface.removeIndex('contact_queries', 'contact_queries_status_created_idx');
    await queryInterface.dropTable('contact_queries');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_contact_queries_status";');
  },
};
