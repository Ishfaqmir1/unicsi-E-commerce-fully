'use strict';

const COLUMN_DEFINITIONS = [
  {
    tableCandidates: ['shopify_orders'],
    columnName: 'store_id',
    columnTypeSql: 'UUID',
  },
  {
    tableCandidates: ['shopify_orders'],
    columnName: 'store_domain',
    columnTypeSql: 'VARCHAR(255)',
  },
  {
    tableCandidates: ['DropshipperShopifyPrices', 'dropshippershopifyprices', 'dropshipper_shopify_prices'],
    columnName: 'store_id',
    columnTypeSql: 'UUID',
  },
];

const INDEX_DEFINITIONS = [
  {
    name: 'idx_shopify_orders_dropshipper_store_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"dropshipper_id", "store_id", "created_at"',
  },
  {
    name: 'idx_shopify_orders_store_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"store_id", "created_at"',
  },
  {
    name: 'idx_dsp_user_store',
    tableCandidates: ['DropshipperShopifyPrices', 'dropshippershopifyprices', 'dropshipper_shopify_prices'],
    columnsSql: '"user_id", "store_id"',
  },
];

function quoteIdentifier(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

async function getExistingTables(queryInterface) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';`,
  );
  return new Set(rows.map((row) => row.table_name));
}

function resolveTableName(existingTables, tableCandidates) {
  return tableCandidates.find((tableName) => existingTables.has(tableName)) || null;
}

async function addColumnIfMissing(queryInterface, existingTables, definition) {
  const tableName = resolveTableName(existingTables, definition.tableCandidates);
  if (!tableName) {
    return null;
  }

  await queryInterface.sequelize.query(
    `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN IF NOT EXISTS ${quoteIdentifier(definition.columnName)} ${definition.columnTypeSql};`,
  );

  return tableName;
}

async function dropColumnIfExists(queryInterface, existingTables, definition) {
  const tableName = resolveTableName(existingTables, definition.tableCandidates);
  if (!tableName) {
    return;
  }

  await queryInterface.sequelize.query(
    `ALTER TABLE ${quoteIdentifier(tableName)} DROP COLUMN IF EXISTS ${quoteIdentifier(definition.columnName)};`,
  );
}

async function createIndexIfPossible(queryInterface, existingTables, definition) {
  const tableName = resolveTableName(existingTables, definition.tableCandidates);
  if (!tableName) {
    return null;
  }

  await queryInterface.sequelize.query(
    `CREATE INDEX IF NOT EXISTS ${quoteIdentifier(definition.name)} ON ${quoteIdentifier(tableName)} USING btree (${definition.columnsSql});`,
  );

  return tableName;
}

async function dropIndexIfExists(queryInterface, indexName) {
  await queryInterface.sequelize.query(
    `DROP INDEX IF EXISTS ${quoteIdentifier(indexName)};`,
  );
}

module.exports = {
  async up(queryInterface) {
    const existingTables = await getExistingTables(queryInterface);
    const touchedTables = new Set();

    for (const definition of COLUMN_DEFINITIONS) {
      const tableName = await addColumnIfMissing(queryInterface, existingTables, definition);
      if (tableName) {
        touchedTables.add(tableName);
      }
    }

    for (const definition of INDEX_DEFINITIONS) {
      const tableName = await createIndexIfPossible(queryInterface, existingTables, definition);
      if (tableName) {
        touchedTables.add(tableName);
      }
    }

    for (const tableName of touchedTables) {
      try {
        await queryInterface.sequelize.query(`ANALYZE ${quoteIdentifier(tableName)};`);
      } catch (_error) {
        // Best effort.
      }
    }
  },

  async down(queryInterface) {
    const existingTables = await getExistingTables(queryInterface);

    for (const definition of INDEX_DEFINITIONS) {
      await dropIndexIfExists(queryInterface, definition.name);
    }

    for (const definition of COLUMN_DEFINITIONS) {
      await dropColumnIfExists(queryInterface, existingTables, definition);
    }
  },
};
