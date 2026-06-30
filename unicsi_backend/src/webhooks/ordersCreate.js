// src/webhooks/ordersCreate.js  ← SHOPIFY APP REPO

const { forwardOrderToUnicsi } = require('../services/unicsiClient');
const { updateShopifyOrder }   = require('../services/shopifyClient');

module.exports = async function handleOrderCreate(orderPayload) {
  // 1. Forward the order to YOUR backend
  const unicsiOrder = await forwardOrderToUnicsi(orderPayload);

  // 2. Update the Shopify order with a note using the Shopify API client
  await updateShopifyOrder(
    session,
    orderPayload.id,
    `Forwarded to Unicsi. Ref: ${unicsiOrder.id}`
  );
};