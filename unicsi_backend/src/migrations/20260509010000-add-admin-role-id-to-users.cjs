'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable('Users');

    if (!tableDescription.admin_role_id) {
      await queryInterface.addColumn('Users', 'admin_role_id', {
        type: Sequelize.UUID,
        allowNull: true,
        references: {
          model: 'admin_roles',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    }
  },

  async down(queryInterface) {
    const tableDescription = await queryInterface.describeTable('Users');

    if (tableDescription.admin_role_id) {
      await queryInterface.removeColumn('Users', 'admin_role_id');
    }
  },
};