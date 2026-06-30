'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    let tableDescription = null;
    try {
      tableDescription = await queryInterface.describeTable('supplier_pricing');
    } catch (error) {
      return;
    }

    if (!tableDescription.variant_id) {
      await queryInterface.addColumn('supplier_pricing', 'variant_id', {
        type: Sequelize.UUID,
        allowNull: true,
      });
    }

    const indexes = await queryInterface.showIndex('supplier_pricing').catch(() => []);
    const hasVariantIndex = Array.isArray(indexes)
      ? indexes.some((index) => index?.name === 'idx_supplier_pricing_variant_id')
      : false;

    if (!hasVariantIndex) {
      await queryInterface
        .addIndex('supplier_pricing', ['variant_id'], {
          name: 'idx_supplier_pricing_variant_id',
        })
        .catch(() => {});
    }
  },

  async down(queryInterface) {
    let tableDescription = null;
    try {
      tableDescription = await queryInterface.describeTable('supplier_pricing');
    } catch (error) {
      return;
    }

    await queryInterface
      .removeIndex('supplier_pricing', 'idx_supplier_pricing_variant_id')
      .catch(() => {});

    if (tableDescription.variant_id) {
      await queryInterface.removeColumn('supplier_pricing', 'variant_id');
    }
  },
};
