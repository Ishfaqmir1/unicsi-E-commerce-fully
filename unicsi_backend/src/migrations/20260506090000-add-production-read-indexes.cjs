'use strict';

const INDEX_DEFINITIONS = [
  {
    name: 'idx_users_email_lower',
    tableCandidates: ['Users', 'users'],
    columnsSql: 'LOWER("email")',
    unique: false,
  },
  {
    name: 'idx_users_role_status',
    tableCandidates: ['Users', 'users'],
    columnsSql: '"role", "status"',
  },
  {
    name: 'idx_users_role_created_at',
    tableCandidates: ['Users', 'users'],
    columnsSql: '"role", "createdAt" DESC',
  },
  {
    name: 'idx_users_admin_role_status',
    tableCandidates: ['Users', 'users'],
    columnsSql: '"admin_role_id", "status"',
  },
  {
    name: 'idx_suppliers_email_lower',
    tableCandidates: ['suppliers'],
    columnsSql: 'LOWER("email")',
  },
  {
    name: 'idx_suppliers_account_status',
    tableCandidates: ['suppliers'],
    columnsSql: '"account_status"',
  },
  {
    name: 'idx_suppliers_created_at',
    tableCandidates: ['suppliers'],
    columnsSql: '"created_at" DESC',
  },
  {
    name: 'idx_resellers_user_id',
    tableCandidates: ['resellers'],
    columnsSql: '"user_id"',
  },
  {
    name: 'idx_resellers_status_user',
    tableCandidates: ['resellers'],
    columnsSql: '"status", "user_id"',
  },
  {
    name: 'idx_dropshipper_kyc_status_submitted',
    tableCandidates: ['dropshipper_kyc', 'dropshipper_kycs'],
    columnsSql: '"status", "submitted_at" DESC',
  },
  {
    name: 'idx_dropshipper_source_user_status_created',
    tableCandidates: ['dropshipper_source_requests', 'dropshipper_source_request'],
    columnsSql: '"user_id", "status", "created_at" DESC',
  },
  {
    name: 'idx_dropshipper_source_status_created',
    tableCandidates: ['dropshipper_source_requests', 'dropshipper_source_request'],
    columnsSql: '"status", "created_at" DESC',
  },
  {
    name: 'idx_dropshipper_shopify_secrets_user',
    tableCandidates: ['dropshipper_shopify_secretes'],
    columnsSql: '"user_id"',
  },
  {
    name: 'idx_dropshipper_shopify_price_user_product',
    tableCandidates: ['DropshipperShopifyPrices', 'dropshippershopifyprices', 'dropshipper_shopify_prices'],
    columnsSql: '"user_id", "product_id"',
  },
  {
    name: 'idx_dropshipper_shopify_price_user_shopify_product',
    tableCandidates: ['DropshipperShopifyPrices', 'dropshippershopifyprices', 'dropshipper_shopify_prices'],
    columnsSql: '"user_id", "shopify_product_id"',
  },
  {
    name: 'idx_shopify_store_user_active',
    tableCandidates: ['shopify_store', 'shopify_stores'],
    columnsSql: '"user_id", "is_active", "uninstalled_at"',
  },
  {
    name: 'idx_shopify_store_user_uninstalled_updated',
    tableCandidates: ['shopify_store', 'shopify_stores'],
    columnsSql: '"user_id", "uninstalled_at", "updatedAt" DESC',
  },
  {
    name: 'idx_shopify_store_store_name',
    tableCandidates: ['shopify_store', 'shopify_stores'],
    columnsSql: 'LOWER("store_name")',
  },
  {
    name: 'idx_shopify_product_user_updated',
    tableCandidates: ['shopify_products', 'shopify_product'],
    columnsSql: '"user_id", "shopify_updated_at" DESC',
  },
  {
    name: 'idx_shopify_product_user_status_updated',
    tableCandidates: ['shopify_products', 'shopify_product'],
    columnsSql: '"user_id", "status", "shopify_updated_at" DESC',
  },
  {
    name: 'idx_shopify_orders_dropshipper_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"dropshipper_id", "created_at" DESC',
  },
  {
    name: 'idx_shopify_orders_dropshipper_status_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"dropshipper_id", "dropshipper_order_status", "created_at" DESC',
  },
  {
    name: 'idx_shopify_orders_supplier_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"supplier_id", "created_at" DESC',
  },
  {
    name: 'idx_shopify_orders_supplier_status_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"supplier_id", "status", "created_at" DESC',
  },
  {
    name: 'idx_shopify_orders_status_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"status", "created_at" DESC',
  },
  {
    name: 'idx_shopify_orders_payment_status_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"payment_status", "created_at" DESC',
  },
  {
    name: 'idx_shopify_orders_payment_method_created',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"payment_method", "created_at" DESC',
  },
  {
    name: 'idx_shopify_orders_awb_code',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"awb_code"',
  },
  {
    name: 'idx_shopify_orders_tracking_number',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"tracking_number"',
  },
  {
    name: 'idx_shopify_orders_created_at',
    tableCandidates: ['shopify_orders'],
    columnsSql: '"created_at" DESC',
  },
  {
    name: 'idx_shopify_order_items_order_id',
    tableCandidates: ['shopify_order_items'],
    columnsSql: '"order_id"',
  },
  {
    name: 'idx_shopify_order_items_supplier_order',
    tableCandidates: ['shopify_order_items'],
    columnsSql: '"supplier_id", "order_id"',
  },
  {
    name: 'idx_shopify_order_items_product_id',
    tableCandidates: ['shopify_order_items'],
    columnsSql: '"product_id"',
  },
  {
    name: 'idx_shopify_order_items_sku',
    tableCandidates: ['shopify_order_items'],
    columnsSql: '"sku"',
  },
  {
    name: 'idx_shopify_order_items_order_line',
    tableCandidates: ['shopify_order_items'],
    columnsSql: '"order_id", "shopify_line_item_id"',
  },
  {
    name: 'idx_shopify_order_status_history_order_changed',
    tableCandidates: ['shopify_order_status_history'],
    columnsSql: '"order_id", "changed_at" DESC',
  },
  {
    name: 'idx_products_supplier_status_created',
    tableCandidates: ['products'],
    columnsSql: '"supplier_id", "approval_status", "lifecycle_status", "created_at" DESC',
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
    name: 'idx_products_category_status_created',
    tableCandidates: ['products'],
    columnsSql: '"category_id", "approval_status", "lifecycle_status", "created_at" DESC',
  },
  {
    name: 'idx_product_variants_product_active',
    tableCandidates: ['product_variants'],
    columnsSql: '"product_id", "is_active"',
  },
  {
    name: 'idx_product_variants_shopify_variant_id',
    tableCandidates: ['product_variants'],
    columnsSql: '"shopify_variant_id"',
  },
  {
    name: 'idx_product_images_product_sort',
    tableCandidates: ['product_images'],
    columnsSql: '"product_id", "sort_order"',
  },
  {
    name: 'idx_inventory_variant_active',
    tableCandidates: ['inventory'],
    columnsSql: '"variant_id", "is_active"',
  },
  {
    name: 'idx_inventory_sku_active',
    tableCandidates: ['inventory'],
    columnsSql: '"sku", "is_active"',
  },
  {
    name: 'idx_supplier_pricing_sku',
    tableCandidates: ['supplier_pricing'],
    columnsSql: '"sku"',
  },
  {
    name: 'idx_supplier_pricing_variant_id',
    tableCandidates: ['supplier_pricing'],
    columnsSql: '"variant_id"',
  },
  {
    name: 'idx_ndr_cases_order_item_status',
    tableCandidates: ['ndr_cases'],
    columnsSql: '"order_item_id", "status"',
  },
  {
    name: 'idx_ndr_cases_awb',
    tableCandidates: ['ndr_cases'],
    columnsSql: '"awb"',
  },
  {
    name: 'idx_return_orders_dropshipper_created',
    tableCandidates: ['return_orders'],
    columnsSql: '"dropshipper_id", "created_at" DESC',
  },
  {
    name: 'idx_return_orders_supplier_created',
    tableCandidates: ['return_orders'],
    columnsSql: '"supplier_id", "created_at" DESC',
  },
  {
    name: 'idx_return_orders_status_created',
    tableCandidates: ['return_orders'],
    columnsSql: '"status", "created_at" DESC',
  },
  {
    name: 'idx_return_status_history_return_changed',
    tableCandidates: ['return_status_history'],
    columnsSql: '"return_id", "changed_at" DESC',
  },
  {
    name: 'idx_ledger_entries_entity_created',
    tableCandidates: ['ledger_entries'],
    columnsSql: '"entity_type", "entity_id", "created_at" DESC',
  },
  {
    name: 'idx_ledger_entries_reference',
    tableCandidates: ['ledger_entries'],
    columnsSql: '"reference_type", "reference_id"',
  },
  {
    name: 'idx_settlements_entity_status_created',
    tableCandidates: ['settlements'],
    columnsSql: '"entity_type", "entity_id", "settlement_status", "created_at" DESC',
  },
  {
    name: 'idx_notifications_user_read_created',
    tableCandidates: ['notifications'],
    columnsSql: '"user_id", "is_read", "created_at" DESC',
  },
  {
    name: 'idx_orders_reseller_type_created',
    tableCandidates: ['orders'],
    columnsSql: '"reseller_id", "order_type", "createdAt" DESC',
  },
  {
    name: 'idx_orders_supplier_type_created',
    tableCandidates: ['orders'],
    columnsSql: '"supplier_id", "order_type", "createdAt" DESC',
  },
  {
    name: 'idx_orders_status_created',
    tableCandidates: ['orders'],
    columnsSql: '"order_status", "createdAt" DESC',
  },
  {
    name: 'idx_orders_payment_status_created',
    tableCandidates: ['orders'],
    columnsSql: '"payment_status", "createdAt" DESC',
  },
  {
    name: 'idx_order_items_order_id',
    tableCandidates: ['order_items'],
    columnsSql: '"order_id"',
  },
  {
    name: 'idx_order_items_sku',
    tableCandidates: ['order_items'],
    columnsSql: '"sku"',
  },
  {
    name: 'idx_bulk_upload_orders_supplier_created',
    tableCandidates: ['BulkOrderUploads', 'bulk_order_uploads'],
    columnsSql: '"supplier_id", "created_at" DESC',
  },
  {
    name: 'idx_bulk_upload_orders_supplier_status_created',
    tableCandidates: ['BulkOrderUploads', 'bulk_order_uploads'],
    columnsSql: '"supplier_id", "status", "created_at" DESC',
  },
  {
    name: 'idx_bulk_upload_history_supplier_uploaded',
    tableCandidates: ['BulkUploadHistory', 'bulk_upload_histories'],
    columnsSql: '"supplier_id", "uploaded_at" DESC',
  },
  {
    name: 'idx_bulk_upload_history_status_uploaded',
    tableCandidates: ['BulkUploadHistory', 'bulk_upload_histories'],
    columnsSql: '"status", "uploaded_at" DESC',
  },
  {
    name: 'idx_csv_upload_error_uploaded',
    tableCandidates: ['CsvUploadErrors', 'csv_upload_errors'],
    columnsSql: '"uploaded_at" DESC',
  },
  {
    name: 'idx_otps_email_expires',
    tableCandidates: ['OTPs', 'otps', 'OTP', 'otp'],
    columnsSql: '"email", "expiresAt" DESC',
  },
  {
    name: 'idx_support_tickets_supplier_status_created',
    tableCandidates: ['support_tickets'],
    columnsSql: '"supplier_id", "status", "created_at" DESC',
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
  {
    name: 'idx_support_tickets_requester_email_lower',
    tableCandidates: ['support_tickets'],
    columnsSql: 'LOWER("requester_email")',
  },
];

function quoteIdentifier(identifier) {
  return `"${String(identifier).replace(/"/g, '""')}"`;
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

function getPgErrorCode(error) {
  return error?.original?.code || error?.parent?.code || null;
}

async function runCreateIndex(queryInterface, concurrentSql, fallbackSql) {
  try {
    await queryInterface.sequelize.query(concurrentSql);
    return;
  } catch (error) {
    const code = getPgErrorCode(error);

    // CREATE INDEX CONCURRENTLY cannot run in txn/pipeline mode in some clients.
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

  const uniqueClause = definition.unique ? 'UNIQUE ' : '';
  const concurrentSql = `CREATE ${uniqueClause}INDEX CONCURRENTLY IF NOT EXISTS ${quoteIdentifier(definition.name)} ON ${quoteIdentifier(tableName)} USING btree (${definition.columnsSql});`;
  const fallbackSql = `CREATE ${uniqueClause}INDEX IF NOT EXISTS ${quoteIdentifier(definition.name)} ON ${quoteIdentifier(tableName)} USING btree (${definition.columnsSql});`;

  try {
    await runCreateIndex(queryInterface, concurrentSql, fallbackSql);
    return tableName;
  } catch (error) {
    const code = getPgErrorCode(error);
    if (code === '42703' || code === '42P01' || code === '42883') {
      // Skip indexes that reference columns/functions unavailable in the current env schema.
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
    const existingTables = await getExistingTables(queryInterface);
    const touchedTables = new Set();

    for (const definition of INDEX_DEFINITIONS) {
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
    for (const definition of INDEX_DEFINITIONS) {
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
