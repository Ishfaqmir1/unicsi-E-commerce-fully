// src/services/shopifyClient.js  ← SHOPIFY APP REPO ONLY

const { shopifyApi } = require('@shopify/shopify-api');

// ✅ client.get()  — read products from the merchant's Shopify store
async function getShopifyProducts(session) {
  const client = new shopifyApi.clients.Rest({ session });
  return await client.get({
    path: 'products',
    query: { limit: 50 }
  });
}

// ✅ client.post()  — push an imported product INTO Shopify
async function createShopifyProduct(session, productData) {
  const client = new shopifyApi.clients.Rest({ session });
  return await client.post({
    path: 'products',
    data: { product: productData }
  });
}

// ✅ client.put()  — update an order in Shopify (e.g. add tracking note)
async function updateShopifyOrder(session, orderId, note) {
  const client = new shopifyApi.clients.Rest({ session });
  return await client.put({
    path: `orders/${orderId}`,
    data: { order: { note } }
  });
}