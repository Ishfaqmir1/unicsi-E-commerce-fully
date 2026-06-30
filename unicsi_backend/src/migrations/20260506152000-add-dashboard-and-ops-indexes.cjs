'use strict';

const DASHBOARD_AND_OPS_INDEX_DEFINITIONS = [
  {
    name: 'idx_orders_created_at_desc',
    tableCandidates: ['orders'],
    columnsSql: '"createdAt" DESC',
  },
  {
    name: 'idx_orders_updated_at_desc',
    tableCandidates: ['orders'],
    columnsSql: '"updatedAt" DESC',
  },
  {
    name: 'idx_orders_created_at_status',
    tableCandidates: ['orders'],
    columnsSql: '"createdAt" DESC, "order_status"',
  },
  {
    name: 'idx_orders_updated_at_status',
    tableCandidates: ['orders'],
    columnsSql: '"updatedAt" DESC, "order_status"',
  },
  {
    name: 'idx_settlements_status_created_at',
    tableCandidates: ['settlements'],
    columnsSql: '"settlement_status", "createdAt" DESC',
  },
  {
    name: 'idx_settlements_status_updated_at',
    tableCandidates: ['settlements'],
    columnsSql: '"settlement_status", "updatedAt" DESC',
  },
  {
    name: 'idx_settlements_updated_at_desc',
    tableCandidates: ['settlements'],
    columnsSql: '"updatedAt" DESC',
  },
  {
    name: 'idx_supplier_kyc_supplier_status_updated',
    tableCandidates: ['supplier_kycs', 'supplier_kyc'],
    columnsSql: '"supplier_id", "status", "updated_at" DESC',
  },
  {
    name: 'idx_supplier_kyc_supplier_id',
    tableCandidates: ['supplier_kycs', 'supplier_kyc'],
    columnsSql: '"supplier_id"',
  },
  {
    name: 'idx_support_tickets_ticket_number',
    tableCandidates: ['support_tickets'],
    columnsSql: '"ticket_number"',
  },
  {
    name: 'idx_ndr_cases_updated_at_desc',
    tableCandidates: ['ndr_cases'],
    columnsSql: '"updatedAt" DESC',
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

async function analyzeTables(queryInterface, tableNames) {
  for (const tableName of tableNames) {
    try {
      await queryInterface.sequelize.query(`ANALYZE ${quoteIdentifier(tableName)};`);
    } catch (_error) {
      // Best effort.
    }
  }
}

module.exports = {
  async up(queryInterface) {
    const existingTables = await getExistingTables(queryInterface);
    const touchedTables = new Set();

    for (const definition of DASHBOARD_AND_OPS_INDEX_DEFINITIONS) {
      const tableName = await createIndexIfPossible(queryInterface, existingTables, definition);
      if (tableName) {
        touchedTables.add(tableName);
      }
    }

    if (touchedTables.size > 0) {
      await analyzeTables(queryInterface, touchedTables);
    }
  },

  async down(queryInterface) {
    for (const definition of DASHBOARD_AND_OPS_INDEX_DEFINITIONS) {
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
