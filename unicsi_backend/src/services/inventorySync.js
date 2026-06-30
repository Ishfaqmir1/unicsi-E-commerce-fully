async function syncInventory(shopId) {
  // 1. Get all products for this shop
  const products = await prisma.product.findMany({
    where: { shopId }
  });
  
  // 2. Fetch current stock from Unicsi
  const unicsiProductIds = products.map(p => p.unicsiProductId);
  const stockLevels = await fetchUnicsiStockLevels(unicsiProductIds);
  
  // 3. Update Shopify inventory
  const shopifySession = await getShopSession(shopId);
  const shopify = new Shopify(shopifySession);
  
  for (const product of products) {
    const newStock = stockLevels[product.unicsiProductId];
    
    if (product.inventory !== newStock) {
      await shopify.inventoryLevel.set({
        inventory_item_id: product.shopifyInventoryItemId,
        location_id: product.locationId,
        available: newStock
      });
      
      await prisma.product.update({
        where: { id: product.id },
        data: { inventory: newStock }
      });
    }
  }
  
  return { updated: products.length };
}