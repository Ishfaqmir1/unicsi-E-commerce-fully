'use strict';

const ACCESS_ROLES_TABLE_CANDIDATES = ['access_roles', 'AccessRoles'];

function quoteIdentifier(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
}

async function getExistingTables(queryInterface) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = current_schema()`,
  );

  return new Set(
    rows
      .map((row) => {
        if (typeof row === 'string') return row;
        if (Array.isArray(row)) return row[0];
        return row?.tablename || row?.table_name || null;
      })
      .filter(Boolean),
  );
}

function resolveTableName(existingTables, tableCandidates) {
  return tableCandidates.find((tableName) => existingTables.has(tableName)) || null;
}

async function hasColumn(queryInterface, tableName, columnName) {
  try {
    const definition = await queryInterface.describeTable(tableName);
    return Boolean(definition?.[columnName]);
  } catch (_error) {
    return false;
  }
}

module.exports = {
  async up(queryInterface) {
    const existingTables = await getExistingTables(queryInterface);
    const tableName = resolveTableName(existingTables, ACCESS_ROLES_TABLE_CANDIDATES);
    if (!tableName) {
      return;
    }

    await queryInterface.sequelize.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_access_roles_type') THEN
          CREATE TYPE "enum_access_roles_type" AS ENUM ('PREDEFINED', 'CUSTOM');
        END IF;
      END $$;
    `);

    await queryInterface.sequelize.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_access_roles_status') THEN
          CREATE TYPE "enum_access_roles_status" AS ENUM ('ACTIVE', 'INACTIVE');
        END IF;
      END $$;
    `);

    const typeExists = await hasColumn(queryInterface, tableName, 'type');
    if (!typeExists) {
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN "type" "enum_access_roles_type" NOT NULL DEFAULT 'CUSTOM';`,
      );
    }

    const isSystemExists = await hasColumn(queryInterface, tableName, 'is_system');
    if (!isSystemExists) {
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN "is_system" BOOLEAN NOT NULL DEFAULT false;`,
      );
    }

    const statusExists = await hasColumn(queryInterface, tableName, 'status');
    if (!statusExists) {
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN "status" "enum_access_roles_status" NOT NULL DEFAULT 'ACTIVE';`,
      );
    }

    const createdAtExists = await hasColumn(queryInterface, tableName, 'createdAt');
    if (!createdAtExists) {
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW();`,
      );
    }

    const updatedAtExists = await hasColumn(queryInterface, tableName, 'updatedAt');
    if (!updatedAtExists) {
      await queryInterface.sequelize.query(
        `ALTER TABLE ${quoteIdentifier(tableName)} ADD COLUMN "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW();`,
      );
    }
  },

  async down(queryInterface) {
    const existingTables = await getExistingTables(queryInterface);
    const tableName = resolveTableName(existingTables, ACCESS_ROLES_TABLE_CANDIDATES);
    if (!tableName) {
      return;
    }

    const columnsToRemove = ['updatedAt', 'createdAt', 'status', 'is_system', 'type'];

    for (const columnName of columnsToRemove) {
      const exists = await hasColumn(queryInterface, tableName, columnName);
      if (exists) {
        await queryInterface.removeColumn(tableName, columnName);
      }
    }
  },
};

