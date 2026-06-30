'use strict';

/** @type {import('sequelize-cli').Migration} */

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableExists = await queryInterface.sequelize.query(
      `
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = 'DropshipperShopifyPrices'
      );
      `,
      { type: Sequelize.QueryTypes.SELECT }
    );

    if (!tableExists[0].exists) {
      await queryInterface.createTable('DropshipperShopifyPrices', {
        id: {
          type: Sequelize.UUID,
          defaultValue: Sequelize.literal('gen_random_uuid()'),
          allowNull: false,
          primaryKey: true,
        },

        user_id: {
          type: Sequelize.UUID,
          allowNull: false,
          references: {
            model: 'Users',
            key: 'user_id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },

        store_id: {
          type: Sequelize.UUID,
          allowNull: true,
          references: {
            model: 'shopify_stores',
            key: 'storeId',
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
        },

        shopify_product_id: {
          type: Sequelize.STRING,
          allowNull: true,
        },

        product_id: {
          type: Sequelize.UUID,
          allowNull: false,
          references: {
            model: 'products',
            key: 'product_id',
          },
          onUpdate: 'CASCADE',
          onDelete: 'CASCADE',
        },

        shopify_product_mrp: {
          type: Sequelize.FLOAT,
          allowNull: false,
          defaultValue: 0,
        },

        created_at: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.fn('NOW'),
        },

        updated_at: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.fn('NOW'),
        },
      });

      await queryInterface.addIndex(
        'DropshipperShopifyPrices',
        ['user_id', 'product_id'],
        {
          name: 'idx_dsp_user_product',
        }
      );

      await queryInterface.addIndex(
        'DropshipperShopifyPrices',
        ['user_id', 'shopify_product_id'],
        {
          name: 'idx_dsp_user_shopify_product',
        }
      );

      await queryInterface.addIndex(
        'DropshipperShopifyPrices',
        ['user_id', 'store_id'],
        {
          name: 'idx_dsp_user_store',
        }
      );

      await queryInterface.addIndex(
        'DropshipperShopifyPrices',
        ['store_id', 'shopify_product_id'],
        {
          name: 'idx_dsp_store_shopify_product',
        }
      );
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('DropshipperShopifyPrices');
  },
};