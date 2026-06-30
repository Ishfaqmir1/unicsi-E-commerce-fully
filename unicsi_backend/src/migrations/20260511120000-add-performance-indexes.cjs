'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    // shopify_orders indexes
    await queryInterface.addIndex('shopify_orders', ['supplier_id', 'created_at'], {
      name: 'idx_orders_supplier_created',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('shopify_orders', ['supplier_id', 'status'], {
      name: 'idx_orders_supplier_status',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('shopify_orders', ['dropshipper_id', 'created_at'], {
      name: 'idx_orders_dropshipper_created',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('shopify_orders', ['status', 'created_at'], {
      name: 'idx_orders_status_created',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('shopify_orders', ['created_at'], {
      name: 'idx_orders_created_at',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('shopify_orders', ['supplier_id', 'dropshipper_order_status', 'created_at'], {
      name: 'idx_orders_supplier_dropstatus_created',
      concurrently: true,
    }).catch(() => {});

    // shopify_order_items indexes
    await queryInterface.addIndex('shopify_order_items', ['order_id'], {
      name: 'idx_order_items_order_id',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('shopify_order_items', ['supplier_id', 'order_id'], {
      name: 'idx_order_items_supplier_order',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('shopify_order_items', ['product_id'], {
      name: 'idx_order_items_product_id',
      concurrently: true,
    }).catch(() => {});

    // ✅ FIX: Unique constraint so ignoreDuplicates: true works correctly.
    // Without this, Postgres has no conflict target for ON CONFLICT DO NOTHING
    // and throws an error that kills the transaction (25P02).
    //
    // NOTE: addConstraint cannot run concurrently — it locks the table briefly.
    // Run this during low-traffic hours if the table is large.
    await queryInterface.addConstraint('shopify_order_items', {
      fields: ['order_id', 'shopify_line_item_id'],
      type: 'unique',
      name: 'uq_order_line_item',
    }).catch((err) => {
      // Already exists — safe to ignore on re-run
      if (err.message.includes('already exists')) return;
      throw err;
    });

    // products indexes
    await queryInterface.addIndex('products', ['supplier_id'], {
      name: 'idx_products_supplier_id',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('products', ['approval_status', 'lifecycle_status'], {
      name: 'idx_products_approval_lifecycle',
      concurrently: true,
    }).catch(() => {});

    // return_orders indexes
    await queryInterface.addIndex('return_orders', ['supplier_id', 'created_at'], {
      name: 'idx_returns_supplier_created',
      concurrently: true,
    }).catch(() => {});

    await queryInterface.addIndex('return_orders', ['status'], {
      name: 'idx_returns_status',
      concurrently: true,
    }).catch(() => {});
  },

  async down(queryInterface) {
    // ✅ Remove unique constraint first before removing indexes
    await queryInterface.removeConstraint(
      'shopify_order_items',
      'uq_order_line_item'
    ).catch(() => {});

    const indexes = [
      ['shopify_orders', 'idx_orders_supplier_created'],
      ['shopify_orders', 'idx_orders_supplier_status'],
      ['shopify_orders', 'idx_orders_dropshipper_created'],
      ['shopify_orders', 'idx_orders_status_created'],
      ['shopify_orders', 'idx_orders_created_at'],
      ['shopify_orders', 'idx_orders_supplier_dropstatus_created'],
      ['shopify_order_items', 'idx_order_items_order_id'],
      ['shopify_order_items', 'idx_order_items_supplier_order'],
      ['shopify_order_items', 'idx_order_items_product_id'],
      ['products', 'idx_products_supplier_id'],
      ['products', 'idx_products_approval_lifecycle'],
      ['return_orders', 'idx_returns_supplier_created'],
      ['return_orders', 'idx_returns_status'],
    ];

    for (const [table, name] of indexes) {
      await queryInterface.removeIndex(table, name).catch(() => {});
    }
  },
};