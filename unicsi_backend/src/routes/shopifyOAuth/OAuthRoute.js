// Install route
app.get('/install', (req, res) => {
  const shop = req.query.shop;
  
  const authUrl = `https://${shop}/admin/oauth/authorize?` +
    `client_id=${SHOPIFY_API_KEY}&` +
    `scope=${SCOPES}&` +
    `redirect_uri=${REDIRECT_URI}`;
  
  res.redirect(authUrl);
});

// Callback route
app.get('/auth/callback', async (req, res) => {
  const { shop, code } = req.query;
  
  // Exchange code for access token
  const accessToken = await getAccessToken(shop, code);
  
  // Store in database
  await prisma.shop.upsert({
    where: { shopDomain: shop },
    create: {
      shopDomain: shop,
      accessToken: accessToken,
      scope: SCOPES
    },
    update: {
      accessToken: accessToken
    }
  });
  
  // Register webhooks
  await registerWebhooks(shop, accessToken);
  
  res.redirect(`/dashboard?shop=${shop}`);
});

app.post('/webhooks/orders/create', async (req, res) => {
  // Verify webhook is from Shopify
  const hmac = req.get('X-Shopify-Hmac-Sha256');
  const verified = verifyWebhook(req.body, hmac);
  
  if (!verified) {
    return res.status(401).send('Unauthorized');
  }
  
  // Process order
  await processNewOrder(req.body);
  
  res.status(200).send('OK');
});