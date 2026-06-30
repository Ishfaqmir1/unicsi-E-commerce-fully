// services/shopifyWebhookService.js

const SHOPIFY_API_VERSION = "2024-01";

const WEBHOOK_TOPICS = [
  "orders/create",
  "orders/updated",
  "orders/cancelled",
  "orders/fulfilled",
];

import { ShopifyWebhook } from "../models/ShopifyWebhook.js";

export const registerShopifyWebhook = async ({ shop, access_token, userId }) => {

  // 1. Validate credentials
  await validateShopCredentials(shop, access_token);

  // 2. Get existing webhooks
  const existingWebhooks = await getExistingWebhooks(shop, access_token);
  console.log(`✅ Found ${existingWebhooks.length} existing webhooks on Shopify`);

  const results = [];

  for (const topic of WEBHOOK_TOPICS) {
    const webhookAddress = `${process.env.BASE_URL}/dropshipper/shopify/create-orders-webhook`;

    try {
      // 3. Check duplicate
      const alreadyExists = existingWebhooks.find(
        (w) => w.topic === topic && w.address === webhookAddress
      );

      if (alreadyExists) {
        console.log(`⏭️  Already registered: ${topic}`);

        // Still upsert to DB in case it's missing there
        await saveWebhookRecord({
          userId,
          shop,
          topic,
          webhookId: String(alreadyExists.id),
          address:   webhookAddress,
        });

        results.push({
          topic,
          status:    "already_registered",
          webhookId: alreadyExists.id,
        });
        continue;
      }

      // 4. Register on Shopify
      console.log(`📡 Registering: ${topic} → ${webhookAddress}`);

      const response = await fetch(
        `https://${shop}/admin/api/${SHOPIFY_API_VERSION}/webhooks.json`,
        {
          method: "POST",
          headers: {
            "X-Shopify-Access-Token": access_token,
            "Content-Type":           "application/json",
          },
          body: JSON.stringify({
            webhook: { topic, address: webhookAddress, format: "json" },
          }),
        }
      );

      const data = await response.json();

      // Log full Shopify response so you can see exact errors
      console.log(`Shopify [${topic}] → HTTP ${response.status}:`, JSON.stringify(data));

      if (!response.ok || data.errors) {
        const errMsg = typeof data.errors === "object"
          ? JSON.stringify(data.errors)
          : data.errors || `HTTP ${response.status}`;

        console.error(`❌ Failed [${topic}]: ${errMsg}`);
        results.push({ topic, status: "failed", error: errMsg });
        continue;
      }

      // 5. Save to DB
      await saveWebhookRecord({
        userId,
        shop,
        topic,
        webhookId: String(data.webhook.id),
        address:   webhookAddress,
      });

      console.log(`✅ Registered [${topic}] id: ${data.webhook.id}`);
      results.push({ topic, status: "registered", webhookId: data.webhook.id });

    } catch (err) {
      // Catch per-topic errors so one failure doesn't stop others
      console.error(`💥 Exception on [${topic}]:`, err.message);
      results.push({ topic, status: "failed", error: err.message });
    }
  }

  return {
    shop,
    webhooks: results,
    summary: {
      registered:         results.filter((r) => r.status === "registered").length,
      already_registered: results.filter((r) => r.status === "already_registered").length,
      failed:             results.filter((r) => r.status === "failed").length,
    },
  };
};

// services/shopifyWebhookService.js - ADD THIS FUNCTION

export const unregisterShopifyWebhook = async ({ shop, access_token, userId, topics = null }) => {
  
  // 1. Validate credentials
  await validateShopCredentials(shop, access_token);

  // 2. Get all existing webhooks from Shopify
  const existingWebhooks = await getExistingWebhooks(shop, access_token);
  console.log(`📋 Found ${existingWebhooks.length} total webhooks on Shopify`);

  // 3. Filter webhooks to delete
  // If topics specified, delete only those topics
  // Otherwise delete all webhooks registered by this app
  const webhooksToDelete = existingWebhooks.filter((webhook) => {
    // Check if webhook belongs to us (matches our base URL)
    const isOurs = webhook.address?.includes(process.env.BASE_URL);
    
    // If topics specified, also check if topic is in the list
    if (topics && Array.isArray(topics) && topics.length > 0) {
      return isOurs && topics.includes(webhook.topic);
    }
    
    // Otherwise delete all our webhooks
    return isOurs;
  });

  console.log(`🎯 Found ${webhooksToDelete.length} webhooks to delete`);

  const results = [];

  // 4. Delete each webhook
  for (const webhook of webhooksToDelete) {
    try {
      console.log(`🗑️  Deleting webhook: ${webhook.topic} (ID: ${webhook.id})`);

      const response = await fetch(
        `https://${shop}/admin/api/2024-01/webhooks/${webhook.id}.json`,
        {
          method: "DELETE",
          headers: {
            "X-Shopify-Access-Token": access_token,
            "Content-Type": "application/json",
          },
        }
      );

      console.log(`Shopify [${webhook.topic}] DELETE → HTTP ${response.status}`);

      if (!response.ok) {
        const data = await response.json();
        const errMsg = JSON.stringify(data.errors || data);
        console.error(`❌ Failed to delete [${webhook.topic}]: ${errMsg}`);
        results.push({
          topic: webhook.topic,
          webhookId: webhook.id,
          status: "failed",
          error: errMsg,
        });
        continue;
      }

      // 5. Delete from database
      await deleteWebhookRecord({
        userId,
        shop,
        topic: webhook.topic,
        webhookId: webhook.id,
      });

      console.log(`✅ Deleted [${webhook.topic}] id: ${webhook.id}`);
      results.push({
        topic: webhook.topic,
        webhookId: webhook.id,
        status: "deleted",
      });

    } catch (err) {
      console.error(`💥 Exception deleting [${webhook.topic}]:`, err.message);
      results.push({
        topic: webhook.topic,
        webhookId: webhook.id,
        status: "failed",
        error: err.message,
      });
    }
  }

  return {
    shop,
    webhooks: results,
    summary: {
      deleted: results.filter((r) => r.status === "deleted").length,
      failed: results.filter((r) => r.status === "failed").length,
      total_requested: webhooksToDelete.length,
    },
  };
};

// ── Helper function to delete from database ──────────────────────────────────

async function deleteWebhookRecord({ userId, shop, topic, webhookId }) {
  try {
    // Delete from database
    await ShopifyWebhook.destroy({
      where: {
        user_id: userId,
        shop,
        topic,
        webhook_id: webhookId,
      },
    });
    console.log(`💾 Deleted from DB: ${topic}`);
  } catch (err) {
    console.error(`⚠️  DB delete failed for [${topic}]:`, err.message);
    // Don't throw - webhook is already deleted from Shopify
  }
}

export async function listShopifyWebhooks({ shop, access_token }) {
  // Validate credentials first
  await validateShopCredentials(shop, access_token);

  // Fetch webhooks from Shopify
  const existingWebhooks = await getExistingWebhooks(shop, access_token);
  console.log(`📋 Found ${existingWebhooks.length} total webhooks on Shopify`);

  return existingWebhooks;
}

// ── helpers ──────────────────────────────────────────────────────────────────

async function validateShopCredentials(shop, access_token) {
  console.log(`🔍 Validating credentials: ${shop}`);

  let res;
  try {
    res = await fetch(
      `https://${shop}/admin/api/${SHOPIFY_API_VERSION}/shop.json`,
      { headers: { "X-Shopify-Access-Token": access_token } }
    );
  } catch (err) {
    // Network error — likely wrong shop domain
    throw new Error(`Cannot reach shop "${shop}" — check the shop domain. ${err.message}`);
  }

  const data = await res.json();
  console.log(`Validation HTTP ${res.status}:`, JSON.stringify(data));

  if (res.status === 401) {
    throw new Error("Invalid access token — make sure you're using a valid token with read_orders + write_orders scopes");
  }
  if (res.status === 402) {
    throw new Error("Shop payment required — the store's Shopify plan is inactive");
  }
  if (res.status === 403) {
    throw new Error("Access forbidden — token is missing required scopes (read_orders, write_orders)");
  }
  if (!res.ok) {
    throw new Error(`Shop validation failed HTTP ${res.status}: ${JSON.stringify(data)}`);
  }

  console.log(`✅ Shop validated: ${data.shop?.name}`);
}

async function getExistingWebhooks(shop, access_token) {
  const res = await fetch(
    `https://${shop}/admin/api/${SHOPIFY_API_VERSION}/webhooks.json`,
    { headers: { "X-Shopify-Access-Token": access_token } }
  );

  if (!res.ok) {
    const data = await res.json();
    throw new Error(`Failed to fetch existing webhooks: ${JSON.stringify(data)}`);
  }

  const data = await res.json();
  return data.webhooks || [];
}

async function saveWebhookRecord({ userId, shop, topic, webhookId, address }) {
  try {
    await ShopifyWebhook.upsert(
      { user_id: userId, shop, topic, webhook_id: webhookId, address, is_active: true },
      { conflictFields: ["shop", "topic"] }
    );
    console.log(`💾 Saved to DB: ${topic}`);
  } catch (err) {
    // DB save failing should not block the whole registration
    console.error(`⚠️  DB save failed for [${topic}]:`, err.message);
  }
}