async function importProductFromUnicsi(unicsiProductId, shopifySession) {
  // 1. Fetch product data from Unicsi API
  const unicsiProduct = await fetchUnicsiProduct(unicsiProductId);
  
  // 2. Transform to Shopify format
  const shopifyProduct = {
    title: unicsiProduct.title,
    body_html: unicsiProduct.description,
    vendor: "Unicsi",
    product_type: unicsiProduct.category,
    variants: [{
      price: unicsiProduct.price,
      sku: unicsiProduct.sku,
      inventory_quantity: unicsiProduct.stock
    }],
    images: unicsiProduct.images.map(img => ({
      src: img.url
    }))
  };
  
  // 3. Create in Shopify
  const shopify = new Shopify({
    shopName: shopifySession.shop,
    accessToken: shopifySession.accessToken
  });
  
  const created = await shopify.product.create(shopifyProduct);
  
  // 4. Store mapping in database
  await prisma.product.create({
    data: {
      shopId: shopifySession.shopId,
      shopifyProductId: created.id.toString(),
      unicsiProductId: unicsiProductId,
      title: created.title,
      price: created.variants[0].price,
      cost: unicsiProduct.cost
    }
  });
  
  return created;
}