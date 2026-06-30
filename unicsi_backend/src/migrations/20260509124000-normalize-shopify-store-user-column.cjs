'use strict';

const TABLE_CANDIDATES = ['shopify_stores', 'shopify_store'];

async function resolveExistingTable(queryInterface) {
  for (const tableName of TABLE_CANDIDATES) {
    try {
      const description = await queryInterface.describeTable(tableName);
      return { tableName, description };
    } catch {
      // Try next table candidate
    }
  }
  return null;
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const resolved = await resolveExistingTable(queryInterface);
    if (!resolved) return;

    const { tableName, description } = resolved;
    const hasCamel = Boolean(description?.userId);
    const hasSnake = Boolean(description?.user_id);

    if (hasCamel && !hasSnake) {
      await queryInterface.renameColumn(tableName, 'userId', 'user_id');
      return;
    }

    if (hasCamel && hasSnake) {
      await queryInterface.sequelize.query(
        `UPDATE "${tableName}" SET "user_id" = COALESCE("user_id", "userId") WHERE "userId" IS NOT NULL;`,
      );
      await queryInterface.removeColumn(tableName, 'userId');
      return;
    }

    if (!hasCamel && !hasSnake) {
      await queryInterface.addColumn(tableName, 'user_id', {
        type: Sequelize.UUID,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const resolved = await resolveExistingTable(queryInterface);
    if (!resolved) return;

    const { tableName, description } = resolved;
    const hasCamel = Boolean(description?.userId);
    const hasSnake = Boolean(description?.user_id);

    if (!hasCamel && hasSnake) {
      await queryInterface.renameColumn(tableName, 'user_id', 'userId');
    }
  },
};

