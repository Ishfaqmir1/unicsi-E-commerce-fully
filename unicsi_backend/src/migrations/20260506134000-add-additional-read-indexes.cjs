'use strict';

const ADDITIONAL_INDEX_DEFINITIONS = [
  {
    name: 'idx_users_role_created_at',
    tableCandidates: ['Users', 'users'],
    columnsSql: '"role", "createdAt" DESC',
  },
  {
    name: 'idx_suppliers_created_at',
    tableCandidates: ['suppliers'],
    columnsSql: '"created_at" DESC',
  },
  {
    name: 'idx_products_supplier_updated',
    tableCandidates: ['products'],
    columnsSql: '"supplier_id", "updated_at" DESC',
  },
  {
    name: 'idx_products_status_lifecycle_created',
    tableCandidates: ['products'],
    columnsSql: '"approval_status", "lifecycle_status", "created_at" DESC',
  },
  {
    name: 'idx_support_tickets_supplier_created',
    tableCandidates: ['support_tickets'],
    columnsSql: '"supplier_id", "created_at" DESC',
  },
  {
    name: 'idx_support_tickets_status_priority_created',
    tableCandidates: ['support_tickets'],
    columnsSql: '"status", "priority", "created_at" DESC',
  },
];

function quoteIdentifier(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

function getPgErrorCode(error) {
  return error?.original?.code || error?.parent?.code || null;
}

async function getExistingTables(queryInterface) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
  );
  return new Set(rows.map((row) => row.table_name));
}

function resolveTableName(existingTables, tableCandidates) {
  return tableCandidates.find((tableName) => existingTables.has(tableName)) || null;
}

async function runCreateIndex(queryInterface, concurrentSql, fallbackSql) {
  try {
    await queryInterface.sequelize.query(concurrentSql);
    return;
  } catch (error) {
    const code = getPgErrorCode(error);
    if (code === '25001') {
      await queryInterface.sequelize.query(fallbackSql);
      return;
    }
    throw error;
  }
}

async function createIndexIfPossible(queryInterface, existingTables, definition) {
  const tableName = resolveTableName(existingTables, definition.tableCandidates);
  if (!tableName) {
    return null;
  }

  const concurrentSql = `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${quoteIdentifier(definition.name)} ON ${quoteIdentifier(tableName)} USING btree (${definition.columnsSql});`;
  const fallbackSql = `CREATE INDEX IF NOT EXISTS ${quoteIdentifier(definition.name)} ON ${quoteIdentifier(tableName)} USING btree (${definition.columnsSql});`;

  try {
    await runCreateIndex(queryInterface, concurrentSql, fallbackSql);
    return tableName;
  } catch (error) {
    const code = getPgErrorCode(error);
    if (code === '42703' || code === '42P01' || code === '42883') {
      return null;
    }
    throw error;
  }
}

module.exports = {
  async up(queryInterface) {
    const existingTables = await getExistingTables(queryInterface);

    for (const definition of ADDITIONAL_INDEX_DEFINITIONS) {
      await createIndexIfPossible(queryInterface, existingTables, definition);
    }
  },

  async down(queryInterface) {
    for (const definition of ADDITIONAL_INDEX_DEFINITIONS) {
      const dropConcurrentlySql = `DROP INDEX CONCURRENTLY IF EXISTS ${quoteIdentifier(definition.name)};`;
      const dropSql = `DROP INDEX IF EXISTS ${quoteIdentifier(definition.name)};`;
      try {
        await queryInterface.sequelize.query(dropConcurrentlySql);
      } catch (error) {
        const code = getPgErrorCode(error);
        if (code === '25001') {
          await queryInterface.sequelize.query(dropSql);
          continue;
        }
        throw error;
      }
    }
  },
};
