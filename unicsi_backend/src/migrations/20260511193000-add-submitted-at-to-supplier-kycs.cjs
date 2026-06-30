'use strict';

const SUPPLIER_KYC_TABLE_CANDIDATES = ['supplier_kycs', 'supplier_kyc'];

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
  async up(queryInterface, Sequelize) {
    const existingTables = await getExistingTables(queryInterface);
    const tableName = resolveTableName(existingTables, SUPPLIER_KYC_TABLE_CANDIDATES);
    if (!tableName) {
      return;
    }

    const submittedAtExists = await hasColumn(queryInterface, tableName, 'submitted_at');
    if (!submittedAtExists) {
      await queryInterface.addColumn(tableName, 'submitted_at', {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }

    // Backfill explicit submission timestamps for clearly reviewed KYC rows.
    await queryInterface.sequelize.query(
      `UPDATE ${quoteIdentifier(tableName)} SET submitted_at = COALESCE(submitted_at, created_at) WHERE status IN ('verified', 'rejected');`,
    );

    // Backfill pending rows that were likely manually submitted later than signup.
    await queryInterface.sequelize.query(
      `UPDATE ${quoteIdentifier(tableName)} AS sk
       SET submitted_at = COALESCE(sk.submitted_at, sk.created_at)
       FROM ${quoteIdentifier('suppliers')} AS s
       WHERE sk.supplier_id = s.supplier_id
         AND sk.status = 'pending'
         AND sk.submitted_at IS NULL
         AND sk.created_at > (s.created_at + INTERVAL '5 minutes');`,
    );
  },

  async down(queryInterface) {
    const existingTables = await getExistingTables(queryInterface);
    const tableName = resolveTableName(existingTables, SUPPLIER_KYC_TABLE_CANDIDATES);
    if (!tableName) {
      return;
    }

    const submittedAtExists = await hasColumn(queryInterface, tableName, 'submitted_at');
    if (submittedAtExists) {
      await queryInterface.removeColumn(tableName, 'submitted_at');
    }
  },
};
