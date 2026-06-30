'use strict';

const SEARCH_INDEX_DEFINITIONS = [
  {
    name: 'idx_users_name_trgm',
    tableCandidates: ['Users', 'users'],
    method: 'gin',
    columnsSql: '"name" gin_trgm_ops',
  },
  {
    name: 'idx_users_email_trgm',
    tableCandidates: ['Users', 'users'],
    method: 'gin',
    columnsSql: '"email" gin_trgm_ops',
  },
  {
    name: 'idx_users_phone_number_trgm',
    tableCandidates: ['Users', 'users'],
    method: 'gin',
    columnsSql: '"phone_number" gin_trgm_ops',
  },
  {
    name: 'idx_suppliers_name_trgm',
    tableCandidates: ['suppliers'],
    method: 'gin',
    columnsSql: '"name" gin_trgm_ops',
  },
  {
    name: 'idx_suppliers_email_trgm',
    tableCandidates: ['suppliers'],
    method: 'gin',
    columnsSql: '"email" gin_trgm_ops',
  },
  {
    name: 'idx_suppliers_number_trgm',
    tableCandidates: ['suppliers'],
    method: 'gin',
    columnsSql: '"number" gin_trgm_ops',
  },
  {
    name: 'idx_support_tickets_subject_trgm',
    tableCandidates: ['support_tickets'],
    method: 'gin',
    columnsSql: '"subject" gin_trgm_ops',
  },
  {
    name: 'idx_support_tickets_requester_email_trgm',
    tableCandidates: ['support_tickets'],
    method: 'gin',
    columnsSql: '"requester_email" gin_trgm_ops',
  },
  {
    name: 'idx_support_tickets_ticket_number_trgm',
    tableCandidates: ['support_tickets'],
    method: 'gin',
    columnsSql: '"ticket_number" gin_trgm_ops',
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

async function ensurePgTrgmExtension(queryInterface) {
  try {
    await queryInterface.sequelize.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
  } catch (_error) {
    // Best effort. In restricted envs this may fail due permissions.
  }

  try {
    const [rows] = await queryInterface.sequelize.query(
      `SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm' LIMIT 1;`,
    );
    return Array.isArray(rows) && rows.length > 0;
  } catch (_error) {
    return false;
  }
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
  if (!tableName) return null;

  const method = definition.method || 'btree';
  const concurrentSql = `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${quoteIdentifier(definition.name)} ON ${quoteIdentifier(tableName)} USING ${method} (${definition.columnsSql});`;
  const fallbackSql = `CREATE INDEX IF NOT EXISTS ${quoteIdentifier(definition.name)} ON ${quoteIdentifier(tableName)} USING ${method} (${definition.columnsSql});`;

  try {
    await runCreateIndex(queryInterface, concurrentSql, fallbackSql);
    return tableName;
  } catch (error) {
    const code = getPgErrorCode(error);
    if (
      code === '42703' || // undefined_column
      code === '42P01' || // undefined_table
      code === '42883' || // undefined_function
      code === '42704' // undefined_object (opclass/extension missing)
    ) {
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
      // Best-effort planner stats refresh.
    }
  }
}

module.exports = {
  async up(queryInterface) {
    const trgmAvailable = await ensurePgTrgmExtension(queryInterface);
    if (!trgmAvailable) {
      return;
    }

    const existingTables = await getExistingTables(queryInterface);
    const touchedTables = new Set();

    for (const definition of SEARCH_INDEX_DEFINITIONS) {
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
    for (const definition of SEARCH_INDEX_DEFINITIONS) {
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
