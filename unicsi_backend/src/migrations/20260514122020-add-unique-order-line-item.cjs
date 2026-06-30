'use strict';

module.exports = {
 async up(queryInterface) {
  await queryInterface.sequelize.query(`
    DELETE FROM shopify_order_items a
    USING shopify_order_items b
    WHERE a.item_id > b.item_id
      AND a.order_id = b.order_id
      AND a.shopify_line_item_id = b.shopify_line_item_id
  `);

  await queryInterface.addConstraint('shopify_order_items', {
    fields: ['order_id', 'shopify_line_item_id'],
    type: 'unique',
    name: 'uq_order_line_item',
  // ✅ ignore if already exists
  }).catch((err) => {
    if (err.message.includes('already exists')) return;
    throw err;
  });
},

  async down(queryInterface) {
    await queryInterface.removeConstraint(
      'shopify_order_items',
      'uq_order_line_item'
    );
  },
};