async function processNewOrder(orderData) {
  // 1. Parse Shopify order
  const order = {
    orderId: orderData.id,
    orderNumber: orderData.order_number,
    customer: {
      name: `${orderData.customer.first_name} ${orderData.customer.last_name}`,
      email: orderData.customer.email,
      phone: orderData.customer.phone
    },
    shipping: orderData.shipping_address,
    items: orderData.line_items
  };
  
  // 2. Check if products are from Unicsi
  const unicsiItems = await getUnicsiProducts(order.items);
  
  if (unicsiItems.length === 0) {
    return; // Not a Unicsi order
  }
  
  // 3. Forward to Unicsi
  const unicsiOrder = await forwardToUnicsi({
    externalOrderId: order.orderId,
    customer: order.customer,
    shipping: order.shipping,
    items: unicsiItems
  });
  
  // 4. Store in database
  await prisma.order.create({
    data: {
      shopifyOrderId: order.orderId,
      orderNumber: order.orderNumber,
      unicsiOrderId: unicsiOrder.id,
      status: 'PROCESSING',
      forwardedToUnicsi: true
    }
  });
  
  return unicsiOrder;
}