import crypto from "crypto";
import { Op } from "sequelize";
import { ShopifyStore, dropshipper_shopify_secretes } from "../models/index.js";

const normalizeShopDomain = (value) =>
  String(value || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();

export const verifyShopifyWebhook = async (req, res, next) => {
  try {
    const hmacHeader = req.headers["x-shopify-hmac-sha256"];
    const shopHeader = req.headers["x-shopify-shop-domain"];
    const normalizedShop = normalizeShopDomain(shopHeader);

    if (!hmacHeader || !normalizedShop) {
      return res.status(401).send("Missing HMAC or shop header");
    }

    if (!req.body) {
      return res.status(400).send("Request body is empty");
    }

    // Step 1: resolve store by normalized shop domain and active records first.
    let store = await ShopifyStore.findOne({
      where: {
        uninstalled_at: null,
        [Op.or]: [
          { store_url: shopHeader },
          { store_url: `https://${normalizedShop}` },
          { store_url: `http://${normalizedShop}` },
        ],
      },
      order: [
        ["is_active", "DESC"],
        ["updatedAt", "DESC"],
      ],
    });

    if (!store) {
      const candidates = await ShopifyStore.findAll({
        where: { uninstalled_at: null },
        order: [
          ["is_active", "DESC"],
          ["updatedAt", "DESC"],
        ],
      });

      store =
        candidates.find(
          (row) => normalizeShopDomain(row?.store_url) === normalizedShop,
        ) || null;
    }

    if (!store) {
      return res.status(401).send(`Store not found for ${shopHeader}`);
    }

    // Step 2: find client secret for the resolved store owner.
    const secrets = await dropshipper_shopify_secretes.findOne({
      where: { user_id: store.user_id },
    });

    // Step 3: fallback to env secret if no custom secret found.
    const sharedSecret =
      secrets?.shopify_client_secret || process.env.SHOPIFY_API_SECRET;

    if (!sharedSecret) {
      return res.status(500).send("No Shopify secret configured");
    }

    // Step 4: verify HMAC against raw body.
    const calculatedHmac = crypto
      .createHmac("sha256", sharedSecret)
      .update(req.body)
      .digest("base64");

    const a = Buffer.from(calculatedHmac);
    const b = Buffer.from(hmacHeader);

    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).send("Invalid HMAC signature");
    }

    // Step 5: parse body and attach store for downstream handlers.
    req.rawBody = req.body;
    req.body = JSON.parse(req.body.toString());
    req.shopifyStore = store;

    next();
  } catch (error) {
    console.error("Webhook verification error:", error);
    res.status(401).send("Verification failed");
  }
};

