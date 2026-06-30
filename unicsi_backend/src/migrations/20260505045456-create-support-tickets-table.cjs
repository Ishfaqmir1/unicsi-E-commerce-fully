'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('support_tickets', {
      ticket_id: {
        type: Sequelize.UUID,
        allowNull: false,
        primaryKey: true,
        defaultValue: Sequelize.UUIDV4,
      },
      ticket_number: {
        type: Sequelize.STRING,
        allowNull: false,
        unique: true,
      },
      supplier_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: {
          model: 'suppliers',
          key: 'supplier_id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      requester_email: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      cc_email: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      subject: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      issue_type: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      attachments: {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: [],
      },
      status: {
        type: Sequelize.ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'),
        allowNull: false,
        defaultValue: 'OPEN',
      },
      priority: {
        type: Sequelize.ENUM('LOW', 'MEDIUM', 'HIGH'),
        allowNull: false,
        defaultValue: 'MEDIUM',
      },
      admin_notes: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      resolved_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      closed_at: {
        type: Sequelize.DATE,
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

    await queryInterface.addIndex('support_tickets', ['supplier_id', 'created_at'], {
      name: 'support_tickets_supplier_created_idx',
    });
    await queryInterface.addIndex('support_tickets', ['status', 'created_at'], {
      name: 'support_tickets_status_created_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('support_tickets', 'support_tickets_status_created_idx');
    await queryInterface.removeIndex('support_tickets', 'support_tickets_supplier_created_idx');
    await queryInterface.dropTable('support_tickets');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_support_tickets_status";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_support_tickets_priority";');
  },
};
