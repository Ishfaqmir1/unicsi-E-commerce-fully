import axios from "axios";
import sequelize from "../config/database.js";

import {
  User,
  Product,
  DropshipperShopifyPrice,
  ShopifyProduct,
  ShopifyStore,
  ShopifyOrder,
  ShopifyOrderItem,
  ProductVariant,
  Supplier,
  Inventory
} from "../models/index.js";
import crypto from "crypto";

import { notifySupplier, notifyDropshipper } from "./email.js";
import { Op } from "sequelize";
import { dropshipper_shopify_secretes } from "../models/index.js";
import { applyLateDispatchPenaltyIfEligible } from "../services/penaltyService.js";

// export const handleShopifyProductPushOrUpdate = async (shopifyProductData, userId) => {
//     const transaction = await sequelize.transaction();

//     try {

//         // ✅ 2. Get Shopify Store
//         const store = await ShopifyStore.findOne({
//             where: { user_id: userId, is_active: true },
//             transaction,
//         });

//         // console.log({
//         //     message: "Shopify store not connected",
//         //     store: store,
//         //     product: product
//         // });

//         if (!store) throw new Error("Shopify store not connected");

//         const shop = store.store_url.replace("https://", "");

//         // ✅ 3. Find or Create Dropshipper Entry
//         const [dropshipEntry] = await DropshipperShopifyPrice.findOrCreate({
//             where: {
//                 user_id: userId,
//                 product_id: productId,
//             },
//             defaults: {
//                 user_id: userId,
//                 product_id: productId,
//                 shopify_product_mrp: newMRP,
//                 shopify_product_id: null,
//             },
//             transaction,
//         });

//         let shopifyResponse;
//         let isNew = false;

//         // ============================================================
//         // 🟢 CASE 1: FIRST TIME PUSH (CREATE PRODUCT)
//         // ============================================================
//         if (!dropshipEntry.shopify_product_id) {
//             isNew = true;

//             const payload = {
//                 product: {
//                     title: product.title || "Sample Product",
//                     body_html: product.description || "description",
//                     vendor: "Your Brand",
//                     product_type: "General",
//                     variants: [
//                         {
//                             price: newMRP,
//                         },
//                     ],
//                 },
//             };

//             const response = await axios.post(
//                 `https://${shop}/admin/api/2024-01/products.json`,
//                 payload,
//                 {
//                     headers: {
//                         "X-Shopify-Access-Token": store.access_token,
//                         "Content-Type": "application/json",
//                     },
//                 }
//             );

//             shopifyResponse = response.data.product;

//             // ✅ Update Dropshipper Entry
//             await dropshipEntry.update(
//                 {
//                     shopify_product_id: shopifyResponse.id,
//                     shopify_product_mrp: newMRP,
//                 },
//                 { transaction }
//             );
//         }

//         // ============================================================
//         // 🔵 CASE 2: UPDATE EXISTING PRODUCT
//         // ============================================================
//         else {
//             const shopifyProductId = dropshipEntry.shopify_product_id;

//             // ⚠️ Ideally fetch variant id from stored JSON
//             const existingProduct = await ShopifyProduct.findByPk(
//                 shopifyProductId
//             );

//             const variantId =
//                 existingProduct?.variants?.[0]?.id || null;

//             const payload = {
//                 product: {
//                     id: shopifyProductId,
//                     variants: [
//                         {
//                             ...(variantId && { id: variantId }),
//                             price: newMRP,
//                         },
//                     ],
//                 },
//             };

//             const response = await axios.put(
//                 `https://${shop}/admin/api/2024-01/products/${shopifyProductId}.json`,
//                 payload,
//                 {
//                     headers: {
//                         "X-Shopify-Access-Token": store.access_token,
//                         "Content-Type": "application/json",
//                     },
//                 }
//             );

//             shopifyResponse = response.data.product;

//             // ✅ Update MRP locally
//             await dropshipEntry.update(
//                 {
//                     shopify_product_mrp: newMRP,
//                 },
//                 { transaction }
//             );
//         }

//         // ============================================================
//         // ✅ SAVE / UPSERT SHOPIFY PRODUCT
//         // ============================================================

//         await ShopifyProduct.upsert(
//             {
//                 shopify_product_id: shopifyResponse.id,
//                 title: shopifyResponse.title,
//                 body_html: shopifyResponse.body_html,
//                 vendor: shopifyResponse.vendor,
//                 product_type: shopifyResponse.product_type,

//                 handle: shopifyResponse.handle,
//                 status: shopifyResponse.status,
//                 tags: shopifyResponse.tags,
//                 published_scope: shopifyResponse.published_scope,

//                 created_at: shopifyResponse.created_at,
//                 updated_at: shopifyResponse.updated_at,
//                 published_at: shopifyResponse.published_at,

//                 admin_graphql_api_id: shopifyResponse.admin_graphql_api_id,

//                 variants: shopifyResponse.variants,
//                 options: shopifyResponse.options,
//                 images: shopifyResponse.images,
//                 image: shopifyResponse.image,

//                 raw_data: shopifyResponse,
//             },
//             { transaction }
//         );

//         await transaction.commit();

//         return {
//             isNew,
//             shopify_product_id: shopifyResponse.id,
//             data: shopifyResponse,
//         };

//     } catch (error) {
//         await transaction.rollback();
//         throw error;
//     }
// };
// services/shopifyProduct.service.js

export const saveShopifyProductHistory = async (shopifyProductData, userId) => {
  try {
    await ShopifyProduct.upsert({
      shopify_product_id: shopifyProductData.id,
      user_id: userId,
      title: shopifyProductData.title,
      body_html: shopifyProductData.body_html,
      vendor: shopifyProductData.vendor,
      product_type: shopifyProductData.product_type,
      handle: shopifyProductData.handle,
      status: shopifyProductData.status,
      tags: shopifyProductData.tags,
      published_scope: shopifyProductData.published_scope,
      shopify_created_at: shopifyProductData.created_at,   // renamed
      shopify_updated_at: shopifyProductData.updated_at,   // renamed
      published_at: shopifyProductData.published_at,
      admin_graphql_api_id: shopifyProductData.admin_graphql_api_id,
      variants: shopifyProductData.variants,
      options: shopifyProductData.options,
      images: shopifyProductData.images,
      image: shopifyProductData.image,
      raw_data: shopifyProductData,
    });

    return { success: true, shopify_product_id: shopifyProductData.id };

  } catch (error) {
    throw error;
  }
};

export const registerShopifyWebhook = async ({ topic, address, userId }) => {
  try {
    const secretKey = await dropshipper_shopify_secretes.findOne({
      where: { user_id: userId },
      attributes: ["shopify_client_secret", "shopify_client_id"]
    });

    const CLIENT_SECRET = secretKey?.shopify_client_secret;
    const CLIENT_ID = secretKey?.shopify_client_id;

    if (!CLIENT_SECRET) {
      throw new Error("Client secret missing");
    }

    const store = await ShopifyStore.findOne({
      where: { user_id: userId, is_active: true },
    });

    if (!store) {
      throw new Error("Shopify store not connected");
    }

    const shop = store.store_url.replace("https://", "");

    // Register Webhook
    await axios.post(
      `https://${shop}/admin/api/2024-01/webhooks.json`,
      {
        webhook: {
          topic,
          address,
          format: "json"
        }
      },
      {
        headers: {
          "X-Shopify-Access-Token": store.access_token,
          "Content-Type": "application/json",
        },
      }
    );

    return {
      success: true,
      message: "Shopify webhook registered successfully",
    };

  } catch (error) {
    console.error("Shopify Webhook Registration Error:", error);
    throw error;
  }
};

// import { Op } from "sequelize";


// Convert order ID to a stable integer for pg_try_advisory_lock
const toAdvisoryKey = (orderId) => {
  const hash = crypto.createHash('sha256').update(String(orderId)).digest('hex');
  return parseInt(hash.substring(0, 8), 16); // safe 32-bit int
};

const normalizeShopDomain = (value) =>
  String(value || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();

const toNullableText = (value) => {
  const normalized = String(value || "").trim();
  return normalized || null;
};

const deriveWebhookOrderStatuses = ({
  topic,
  payload,
  currentStatus,
  currentDropshipperStatus,
}) => {
  const normalizedTopic = String(topic || "").trim().toLowerCase();
  const fulfillmentStatus = String(payload?.fulfillment_status || "")
    .trim()
    .toLowerCase();
  const financialStatus = String(payload?.financial_status || "")
    .trim()
    .toLowerCase();
  const isCancelled =
    normalizedTopic === "orders/cancelled" ||
    Boolean(payload?.cancelled_at) ||
    financialStatus === "voided";

  if (isCancelled) {
    return { status: "Cancelled", dropshipperStatus: "Cancelled" };
  }

  const isFulfilledTopic =
    normalizedTopic === "orders/fulfilled" ||
    fulfillmentStatus === "fulfilled" ||
    fulfillmentStatus === "partial";

  if (isFulfilledTopic) {
    const nextStatus = currentStatus === "Delivered" ? "Delivered" : "Dispatched";
    const nextDropshipperStatus =
      currentDropshipperStatus === "Closed" ? "Closed" : "Shipped";
    return {
      status: nextStatus,
      dropshipperStatus: nextDropshipperStatus,
    };
  }

  return {
    status: currentStatus || "Pending",
    dropshipperStatus: currentDropshipperStatus || "Pending",
  };
};

const derivePaymentStatusUpdate = (financialStatus, currentPaymentStatus) => {
  const normalized = String(financialStatus || "").trim().toLowerCase();
  if (!normalized) return currentPaymentStatus || "pending";
  if (normalized === "refunded" || normalized === "partially_refunded") {
    return "refunded";
  }
  return currentPaymentStatus || "pending";
};

// export const createShopifyOrders = async ({
//   shop,
//   orders,
//   userId,
//   storeId = null,
//   storeDomain = null,
// }) => {
//   const results = [];
//   const normalizedStoreId = String(storeId || "").trim() || null;
//   const normalizedStoreDomain =
//     String(storeDomain || shop || "")
//       .trim()
//       .replace(/^https?:\/\//i, "")
//       .replace(/\/+$/, "")
//       .toLowerCase() || null;

//   const dropshipperUser = await User.findOne({ where: { user_id: userId } });
//   if (!dropshipperUser) throw new Error(`Dropshipper user ${userId} not found`);

//   for (const order of orders) {
//     const orderTag = `[Order ${order.shopifyOrderId}]`;
//     const lockKey = toAdvisoryKey(order.shopifyOrderId);
//     console.log(`\n${orderTag} ─── START PROCESSING (lockKey=${lockKey}) ───`);

//     // ── Acquire advisory lock BEFORE opening transaction ──────────────
//     // If two webhooks arrive simultaneously, second one gets false here
//     const [[{ acquired }]] = await sequelize.query(
//       `SELECT pg_try_advisory_lock(${lockKey}) AS acquired`
//     );

//     if (!acquired) {
//       console.log(`${orderTag} 🛑 Advisory lock not acquired — duplicate webhook, skipping`);
//       results.push({ shopifyOrderId: order.shopifyOrderId, status: "skipped", message: "Duplicate webhook" });
//       continue;
//     }

//     console.log(`${orderTag} 🔒 Advisory lock acquired`);

//     try {
//       const result = await sequelize.transaction(async (transaction) => {

//         // ── 1. Duplicate check ───────────────────────────────────────
//         let existing;
//         try {
//           existing = await ShopifyOrder.findOne({
//             where: { shopify_order_id: String(order.shopifyOrderId) },
//             transaction,
//           });
//           console.log(`${orderTag} ✅ Duplicate check — exists: ${!!existing}`);
//         } catch (err) {
//           console.error(`${orderTag} ❌ Duplicate check FAILED: ${err.message}`);
//           throw err;
//         }

//         if (existing) {
//           console.log(`${orderTag} ⏭ Skipped — already exists`);
//           return { shopifyOrderId: order.shopifyOrderId, status: "skipped" };
//         }

//         // ── 2. Resolve line items ────────────────────────────────────
//         const resolvedItems = [];
//         const supplierGroups = {};

//         for (const item of order.lineItems) {
//           const normalizedSku = toNullableText(item.sku);
//           const normalizedShopifyVariantId = toNullableText(item.variantId);
//           console.log(`${orderTag} -> Line item sku=${normalizedSku || "null"} variantId=${normalizedShopifyVariantId || "null"}`);

//           if (!normalizedSku && !normalizedShopifyVariantId) {
//             console.warn(`${orderTag} Missing SKU and variantId in webhook line item - skipping item`);
//             continue;
//           }

//           const variantWhere = normalizedSku
//             ? {
//               [Op.or]: [
//                 { sku: normalizedSku },
//                 ...(normalizedShopifyVariantId
//                   ? [{ shopify_variant_id: normalizedShopifyVariantId }]
//                   : []),
//               ],
//             }
//             : { shopify_variant_id: normalizedShopifyVariantId };

//           let productVariant;
//           try {
//             productVariant = await ProductVariant.findOne({
//               where: variantWhere,
//               include: [{
//                 model: Product,
//                 as: "product",
//                 attributes: ['product_id', 'supplier_id', 'title', 'transfer_price', 'default_shipping_charge', 'platform_fee'],
//               }],
//               transaction,
//             });
//             console.log(`${orderTag} ProductVariant found: ${!!productVariant}`);
//           } catch (err) {
//             console.error(`${orderTag} ProductVariant.findOne FAILED sku=${normalizedSku || "null"} variantId=${normalizedShopifyVariantId || "null"}: ${err.message}`);
//             throw err;
//           }

//           const product = productVariant?.product;

//           if (!product) {
//             console.warn(`${orderTag} No product for sku=${normalizedSku || "null"} variantId=${normalizedShopifyVariantId || "null"} - skipping item`);
//             continue;
//           }
//           if (!product.supplier_id) {
//             console.warn(`${orderTag} Product ${product.product_id} has no supplier_id - skipping item`);
//             continue;
//           }

//           let supplierExists;
//           try {
//             supplierExists = await Supplier.findOne({
//               where: { supplier_id: product.supplier_id },
//               transaction,
//             });
//             console.log(`${orderTag} Supplier found: ${!!supplierExists}`);
//           } catch (err) {
//             console.error(`${orderTag} Supplier.findOne FAILED id=${product.supplier_id}: ${err.message}`);
//             throw err;
//           }

//           if (!supplierExists) {
//             console.warn(`${orderTag} Supplier ${product.supplier_id} not in DB - skipping item`);
//             continue;
//           }

//           const resolvedItem = {
//             shopifyLineItemId: String(item.id),
//             productId: product.product_id,
//             supplierId: product.supplier_id,
//             supplierSku: productVariant.sku,
//             localVariantId: productVariant.variant_id || null,
//             shopifyVariantId: normalizedShopifyVariantId,
//             title: item.title,
//             variantTitle: item.variant_title,
//             quantity: item.quantity,
//             price: item.price,
//             sku: normalizedSku || productVariant.sku || null,
//             costPrice: Number(productVariant.cost_price || 0),
//             transferPrice: Number(product.transfer_price || 0),
//             shippingCharge: Number(product.default_shipping_charge || 0),
//             platformFee: Number(product.platform_fee || 0),
//           };

//           resolvedItems.push(resolvedItem);

//           const sId = product.supplier_id.toString();
//           if (!supplierGroups[sId]) {
//             supplierGroups[sId] = { supplier: product.supplier_id, items: [] };
//           }
//           supplierGroups[sId].items.push(resolvedItem);
//         }

//         console.log(`${orderTag} ✅ Resolved ${resolvedItems.length} items across ${Object.keys(supplierGroups).length} suppliers`);

//         if (resolvedItems.length === 0) {
//           console.warn(`${orderTag} ⚠️  No valid items found — order failed`);
//           return {
//             shopifyOrderId: order.shopifyOrderId,
//             status: "failed",
//             message: "No matching products with valid suppliers found",
//           };
//         }

//         // ── 3. Create ShopifyOrder + ShopifyOrderItems ───────────────
//         const createdOrders = [];

//         for (const [supplierId, group] of Object.entries(supplierGroups)) {
//           console.log(`${orderTag} → Creating order for supplier ${supplierId}`);

//           // Cost + inventory per item
//           let totalCostPrice = 0;
//           let totalTransferPrice = 0;
//           let totalShippingCharge = 0;
//           let totalPlatformFee = 0;

//           for (const item of group.items) {
//             item.costPrice = Number(item.costPrice || 0);
//             console.log(`${orderTag} Cost sku=${item.sku || "null"} localVariantId=${item.localVariantId || "null"} cost=${item.costPrice}`);
//             totalCostPrice += item.costPrice * item.quantity;
//             totalTransferPrice += item.transferPrice * item.quantity;
//             totalShippingCharge += item.shippingCharge * item.quantity;
//             totalPlatformFee += item.platformFee * item.quantity;

//             if (item.localVariantId) {
//               let inventory;
//               try {
//                 inventory = await Inventory.findOne({
//                   where: { variant_id: item.localVariantId },
//                   transaction,
//                 });
//                 console.log(`${orderTag} Inventory found: ${!!inventory} available=${inventory?.available_stock ?? 'N/A'}`);
//               } catch (err) {
//                 console.error(`${orderTag} Inventory.findOne FAILED variant_id=${item.localVariantId}: ${err.message}`);
//                 throw err;
//               }

//               if (inventory) {
//                 try {
//                   const safeDecrement = Math.min(item.quantity, Number(inventory.available_stock));
//                   await inventory.update({
//                     reserved_stock: Number(inventory.reserved_stock) + item.quantity,
//                     available_stock: Math.max(Number(inventory.available_stock) - safeDecrement, 0),
//                   }, { transaction });
//                   console.log(`${orderTag} Inventory updated - reserved +${item.quantity}, available -${safeDecrement}`);
//                 } catch (err) {
//                   console.error(`${orderTag} Inventory.update FAILED: ${err.message}`);
//                   throw err;
//                 }
//               }
//             }
//           }

//           const totalSellingPrice = group.items.reduce(
//             (sum, i) => sum + Number(i.price) * i.quantity, 0
//           );
//           // Platform margin = Courier Charge + Platform Fee (Unicsi's cut)
//           const platformMargin = totalShippingCharge + totalPlatformFee;
//           // Dropshipper margin = Selling Price - Base Price (TP + C + P)
//           const dropshipperMargin = Math.max(totalSellingPrice - totalCostPrice, 0);
//           const paymentMethod = order.financial_status === "pending" ? "COD" : "Prepaid";

//           // Create ShopifyOrder
//           let platformOrder;
//           try {
//             platformOrder = await ShopifyOrder.create({
//               shopify_order_id: String(order.shopifyOrderId),
//               shopify_order_number: order.shopifyOrderNumber,
//               shopify_order_name: order.shopifyOrderName,
//               dropshipper_id: userId,
//               supplier_id: group.supplier,
//               store_id: normalizedStoreId,
//               store_domain: normalizedStoreDomain,
//               items_json: group.items,
//               shipping_address: order.shippingAddress,
//               billing_address: order.billing_address,
//               customer_shopify_id: String(order.customer?.id || ""),
//               customer_email: order.customerEmail || "",
//               customer_phone: order.phone || "",
//               customer_first_name: order.shippingAddress?.first_name || "",
//               customer_last_name: order.shippingAddress?.last_name || "",
//               shipping_method: order.shipping_lines?.[0]?.title || "Standard",
//               total_price: totalSellingPrice,
//               cost_price: totalCostPrice,
//               platform_margin: platformMargin,
//               supplier_payout: totalTransferPrice,
//               dropshipper_margin: dropshipperMargin,
//               payment_method: paymentMethod,
//               payment_status: "pending",
//               currency: order.currency || "INR",
//               note: order.note || "",
//               status: "Pending",
//               dropshipper_order_status: "Pending",
//             }, { transaction });
//             console.log(`${orderTag}   ✅ ShopifyOrder created id=${platformOrder.order_id}`);

//             // ADD THIS BLOCK:
//             try {
//               await sequelize.query('SELECT 1', { transaction });
//               console.log(`${orderTag}   ✅ TX alive after ShopifyOrder.create`);
//             } catch (e) {
//               console.error(`${orderTag}   💀 TX DEAD after ShopifyOrder.create: ${e.message}`);
//               throw e;
//             }
//           } catch (err) {
//             // Unique violation = duplicate order at DB level
//             if (err.name === 'SequelizeUniqueConstraintError' || err.original?.code === '23505') {
//               console.warn(`${orderTag}   ⚠️  ShopifyOrder unique constraint — already exists at DB level, skipping`);
//               return { shopifyOrderId: order.shopifyOrderId, status: "skipped", message: "DB unique constraint" };
//             }
//             console.error(`${orderTag}   ❌ ShopifyOrder.create FAILED`);
//             console.error(`${orderTag}      name:      ${err.name}`);
//             console.error(`${orderTag}      message:   ${err.message}`);
//             console.error(`${orderTag}      PG detail: ${err.original?.detail || 'none'}`);
//             console.error(`${orderTag}      PG code:   ${err.original?.code || 'none'}`);
//             throw err;
//           }

//           // ADD THIS BLOCK right before: const itemPayload = group.items.map(...)
//           try {
//             await sequelize.query('SELECT 1', { transaction });
//             console.log(`${orderTag}   ✅ TX alive before itemPayload build`);
//           } catch (e) {
//             console.error(`${orderTag}   💀 TX DEAD before itemPayload build: ${e.message}`);
//             throw e;
//           }

//           // Create ShopifyOrderItems (bulk) so analytics can use canonical item rows.
//           const itemPayload = group.items
//             .map((item, index) => {
//               const qty = Number(item.quantity || 0);
//               if (!Number.isFinite(qty) || qty <= 0) return null;

//               const priceNum = Number(item.price);
//               const costNum = Number(item.costPrice);
//               const lineItemId = String(
//                 item.shopifyLineItemId ||
//                 `${order.shopifyOrderId || "unknown"}:${item.shopifyVariantId || item.sku || index}`,
//               ).trim();

//               if (!lineItemId) return null;

//               return {
//                 order_id: platformOrder.order_id,
//                 supplier_id: group.supplier || item.supplierId || null,
//                 product_id: item.productId || null,
//                 shopify_line_item_id: lineItemId,
//                 shopify_variant_id: item.shopifyVariantId
//                   ? String(item.shopifyVariantId)
//                   : null,
//                 supplier_sku: item.supplierSku || null,
//                 sku: item.sku || null,
//                 title: item.title || null,
//                 variant_title: item.variantTitle || null,
//                 quantity: qty,
//                 price: Number.isFinite(priceNum) ? priceNum : 0,
//                 cost_price: Number.isFinite(costNum) ? costNum : 0,
//               };
//             })
//             .filter(Boolean);

//           if (itemPayload.length > 0) {
//             try {
//               // ADD THIS BLOCK right before: await ShopifyOrderItem.bulkCreate(...)
//               try {
//                 await sequelize.query('SELECT 1', { transaction });
//                 console.log(`${orderTag}   ✅ TX alive right before bulkCreate`);
//               } catch (e) {
//                 console.error(`${orderTag}   💀 TX DEAD right before bulkCreate: ${e.message}`);
//                 throw e;
//               }

//               await ShopifyOrderItem.bulkCreate(itemPayload, {
//                 transaction,
//                 ignoreDuplicates: true,
//               });
//               console.log(
//                 `${orderTag}   ✅ ShopifyOrderItems upserted count=${itemPayload.length}`,
//               );
//             } catch (err) {
//               console.error(`${orderTag}   ❌ ShopifyOrderItem.bulkCreate FAILED`);
//               console.error(`${orderTag}      name:      ${err.name}`);
//               console.error(`${orderTag}      message:   ${err.message}`);
//               console.error(`${orderTag}      PG detail: ${err.original?.detail || 'none'}`);
//               console.error(`${orderTag}      PG code:   ${err.original?.code || 'none'}`);
//               throw err;
//             }
//           } else {
//             console.warn(
//               `${orderTag}   ⚠️  No valid line items available for ShopifyOrderItem insert`,
//             );
//           }

//           createdOrders.push(platformOrder.order_id);
//         }

//         console.log(`${orderTag} ✅ Committing transaction`);
//         return {
//           shopifyOrderId: order.shopifyOrderId,
//           shopifyOrderNumber: order.shopifyOrderNumber,
//           status: "created",
//           platformOrderIds: createdOrders,
//           supplierGroups,
//         };

//       }); // transaction auto-commits here

//       results.push(result);

//       // Fire-and-forget notifications AFTER commit
//       if (result.status === "created" && result.supplierGroups) {
//         for (const [, group] of Object.entries(result.supplierGroups)) {
//           Supplier.findOne({ where: { supplier_id: group.supplier } })
//             .then(s => s && notifySupplier({ supplier_id: group.supplier }, s))
//             .catch(err => console.warn(`${orderTag} Supplier notify failed:`, err.message));
//         }
//         notifyDropshipper({ userId }, dropshipperUser)
//           .catch(err => console.warn(`${orderTag} Dropshipper notify failed:`, err.message));
//       }

//     } catch (err) {
//       console.error(`\n${orderTag} ❌ ROLLED BACK`);
//       console.error(`${orderTag}    name:      ${err.name}`);
//       console.error(`${orderTag}    message:   ${err.message}`);
//       console.error(`${orderTag}    PG detail: ${err.original?.detail || 'none'}`);
//       console.error(`${orderTag}    PG code:   ${err.original?.code || 'none'}`);
//       results.push({
//         shopifyOrderId: order.shopifyOrderId,
//         shopifyOrderNumber: order.shopifyOrderNumber,
//         status: "error",
//         message: err.message,
//       });
//     } finally {
//       // ── Always release advisory lock ────────────────────────────────
//       await sequelize.query(`SELECT pg_advisory_unlock(${lockKey})`);
//       console.log(`${orderTag} 🔓 Advisory lock released`);
//     }
//   }

//   return results;
// };


// fix code 

export const createShopifyOrders = async ({
  shop,
  orders,
  userId,
  storeId = null,
  storeDomain = null,
}) => {
  const results = [];
  const normalizedStoreId = String(storeId || "").trim() || null;
  const normalizedStoreDomain =
    String(storeDomain || shop || "")
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "")
      .toLowerCase() || null;

  const dropshipperUser = await User.findOne({ where: { user_id: userId } });
  if (!dropshipperUser) throw new Error(`Dropshipper user ${userId} not found`);

  // ── Pre-load known SKUs & variant IDs for fast filtering ──────────
  const allOrderSkus = new Set();
  const allOrderVariantIds = new Set();
  for (const order of orders) {
    for (const item of order.lineItems || []) {
      const sku = String(item.sku || "").trim();
      const vid = String(item.variantId || "").trim();
      if (sku) allOrderSkus.add(sku);
      if (vid) allOrderVariantIds.add(vid);
    }
  }

  const skuLookupConditions = [];
  if (allOrderSkus.size > 0) skuLookupConditions.push({ sku: { [Op.in]: [...allOrderSkus] } });
  if (allOrderVariantIds.size > 0) skuLookupConditions.push({ shopify_variant_id: { [Op.in]: [...allOrderVariantIds] } });

  const knownSkuSet = new Set();
  const knownVidSet = new Set();
  if (skuLookupConditions.length > 0) {
    const knownVariants = await ProductVariant.findAll({
      where: { [Op.or]: skuLookupConditions },
      attributes: ["sku", "shopify_variant_id"],
      raw: true,
    });
    for (const v of knownVariants) {
      if (v.sku) knownSkuSet.add(String(v.sku).trim());
      if (v.shopify_variant_id) knownVidSet.add(String(v.shopify_variant_id).trim());
    }
  }
  console.log(`[createShopifyOrders] Pre-check: ${orders.length} orders, ${knownSkuSet.size} matching SKUs, ${knownVidSet.size} matching variant IDs`);

  for (const order of orders) {
    const orderTag = `[Order ${order.shopifyOrderId}]`;

    // ── Quick SKU pre-check — skip orders with no matching items ────
    const hasMatch = (order.lineItems || []).some((item) => {
      const sku = String(item.sku || "").trim();
      const vid = String(item.variantId || "").trim();
      return (sku && knownSkuSet.has(sku)) || (vid && knownVidSet.has(vid));
    });
    if (!hasMatch) {
      console.log(`${orderTag} ⏩ Skipped — no matching Unicsi products (pre-check)`);
      results.push({ shopifyOrderId: order.shopifyOrderId, status: "skipped", message: "No matching Unicsi products" });
      continue;
    }

    const lockKey = toAdvisoryKey(order.shopifyOrderId);
    console.log(`\n${orderTag} ─── START PROCESSING (lockKey=${lockKey}) ───`);

    // ── Acquire advisory lock BEFORE opening transaction ──────────────
    const [[{ acquired }]] = await sequelize.query(
      `SELECT pg_try_advisory_lock(${lockKey}) AS acquired`
    );

    if (!acquired) {
      console.log(`${orderTag} 🛑 Advisory lock not acquired — duplicate webhook, skipping`);
      results.push({ shopifyOrderId: order.shopifyOrderId, status: "skipped", message: "Duplicate webhook" });
      continue;
    }

    console.log(`${orderTag} 🔒 Advisory lock acquired`);

    try {
      const result = await sequelize.transaction(async (transaction) => {

        // ── 1. Duplicate check ───────────────────────────────────────
        let existing;
        try {
          existing = await ShopifyOrder.findOne({
            where: { shopify_order_id: String(order.shopifyOrderId) },
            transaction,
          });
          console.log(`${orderTag} ✅ Duplicate check — exists: ${!!existing}`);
        } catch (err) {
          console.error(`${orderTag} ❌ Duplicate check FAILED: ${err.message}`);
          throw err;
        }

        if (existing) {
          console.log(`${orderTag} ⏭ Skipped — already exists`);
          return { shopifyOrderId: order.shopifyOrderId, status: "skipped" };
        }

        // ── 2. Resolve line items ────────────────────────────────────
        const resolvedItems = [];
        const supplierGroups = {};

        for (const item of order.lineItems) {
          const normalizedSku = toNullableText(item.sku);
          const normalizedShopifyVariantId = toNullableText(item.variantId);
          console.log(`${orderTag} -> Line item sku=${normalizedSku || "null"} variantId=${normalizedShopifyVariantId || "null"}`);

          if (!normalizedSku && !normalizedShopifyVariantId) {
            console.warn(`${orderTag} Missing SKU and variantId in webhook line item - skipping item`);
            continue;
          }

          const variantWhere = normalizedSku
            ? {
              [Op.or]: [
                { sku: normalizedSku },
                ...(normalizedShopifyVariantId
                  ? [{ shopify_variant_id: normalizedShopifyVariantId }]
                  : []),
              ],
            }
            : { shopify_variant_id: normalizedShopifyVariantId };

          let productVariant;
          try {
            productVariant = await ProductVariant.findOne({
              where: variantWhere,
              include: [{
                model: Product,
                as: "product",
                attributes: ['product_id', 'supplier_id', 'title', 'transfer_price', 'default_shipping_charge', 'platform_fee'],
              }],
              transaction,
            });
            console.log(`${orderTag} ProductVariant found: ${!!productVariant}`);
          } catch (err) {
            console.error(`${orderTag} ProductVariant.findOne FAILED sku=${normalizedSku || "null"} variantId=${normalizedShopifyVariantId || "null"}: ${err.message}`);
            throw err;
          }

          const product = productVariant?.product;

          if (!product) {
            console.warn(`${orderTag} No product for sku=${normalizedSku || "null"} variantId=${normalizedShopifyVariantId || "null"} - skipping item`);
            continue;
          }
          if (!product.supplier_id) {
            console.warn(`${orderTag} Product ${product.product_id} has no supplier_id - skipping item`);
            continue;
          }

          let supplierExists;
          try {
            supplierExists = await Supplier.findOne({
              where: { supplier_id: product.supplier_id },
              transaction,
            });
            console.log(`${orderTag} Supplier found: ${!!supplierExists}`);
          } catch (err) {
            console.error(`${orderTag} Supplier.findOne FAILED id=${product.supplier_id}: ${err.message}`);
            throw err;
          }

          if (!supplierExists) {
            console.warn(`${orderTag} Supplier ${product.supplier_id} not in DB - skipping item`);
            continue;
          }

          const resolvedItem = {
            shopifyLineItemId: String(item.id),
            productId: product.product_id,
            supplierId: product.supplier_id,
            supplierSku: productVariant.sku,
            localVariantId: productVariant.variant_id || null,
            shopifyVariantId: normalizedShopifyVariantId,
            title: item.title,
            variantTitle: item.variant_title,
            quantity: item.quantity,
            price: item.price,
            sku: normalizedSku || productVariant.sku || null,
            costPrice: Number(productVariant.cost_price || 0),
            transferPrice: Number(product.transfer_price || 0),
            shippingCharge: Number(product.default_shipping_charge || 0),
            platformFee: Number(product.platform_fee || 0),
          };

          resolvedItems.push(resolvedItem);

          const sId = product.supplier_id.toString();
          if (!supplierGroups[sId]) {
            supplierGroups[sId] = { supplier: product.supplier_id, items: [] };
          }
          supplierGroups[sId].items.push(resolvedItem);
        }

        console.log(`${orderTag} ✅ Resolved ${resolvedItems.length} items across ${Object.keys(supplierGroups).length} suppliers`);

        if (resolvedItems.length === 0) {
          console.warn(`${orderTag} ⚠️  No valid items found — order failed`);
          return {
            shopifyOrderId: order.shopifyOrderId,
            status: "failed",
            message: "No matching products with valid suppliers found",
          };
        }

        // ── 3. Create ShopifyOrder + ShopifyOrderItems ───────────────
        const createdOrders = [];

        // ✅ FIX: Track the shopify_order_id we've already inserted in THIS
        // transaction so that a second supplier group for the same order does
        // NOT attempt another ShopifyOrder.create (which would explode with a
        // unique-constraint error and kill the transaction before bulkCreate).
        const insertedShopifyOrderIds = new Set();

        for (const [supplierId, group] of Object.entries(supplierGroups)) {
          console.log(`${orderTag} → Creating order for supplier ${supplierId}`);

          // Cost + inventory per item
          let totalCostPrice = 0;
          let totalTransferPrice = 0;
          let totalShippingCharge = 0;
          let totalPlatformFee = 0;

          for (const item of group.items) {
            item.costPrice = Number(item.costPrice || 0);
            console.log(`${orderTag} Cost sku=${item.sku || "null"} localVariantId=${item.localVariantId || "null"} cost=${item.costPrice}`);
            totalCostPrice += item.costPrice * item.quantity;
            totalTransferPrice += item.transferPrice * item.quantity;
            totalShippingCharge += item.shippingCharge * item.quantity;
            totalPlatformFee += item.platformFee * item.quantity;

            if (item.localVariantId) {
              let inventory;
              try {
                inventory = await Inventory.findOne({
                  where: { variant_id: item.localVariantId },
                  transaction,
                });
                console.log(`${orderTag} Inventory found: ${!!inventory} available=${inventory?.available_stock ?? 'N/A'}`);
              } catch (err) {
                console.error(`${orderTag} Inventory.findOne FAILED variant_id=${item.localVariantId}: ${err.message}`);
                throw err;
              }

              if (inventory) {
                try {
                  const safeDecrement = Math.min(item.quantity, Number(inventory.available_stock));
                  await inventory.update({
                    reserved_stock: Number(inventory.reserved_stock) + item.quantity,
                    available_stock: Math.max(Number(inventory.available_stock) - safeDecrement, 0),
                  }, { transaction });
                  console.log(`${orderTag} Inventory updated - reserved +${item.quantity}, available -${safeDecrement}`);
                } catch (err) {
                  console.error(`${orderTag} Inventory.update FAILED: ${err.message}`);
                  throw err;
                }
              }
            }
          }

          const totalSellingPrice = group.items.reduce(
            (sum, i) => sum + Number(i.price) * i.quantity, 0
          );
          const platformMargin = totalShippingCharge + totalPlatformFee;
          const dropshipperMargin = Math.max(totalSellingPrice - totalCostPrice, 0);
          const paymentMethod = order.financial_status === "pending" ? "COD" : "Prepaid";

          // ✅ FIX: Only create ShopifyOrder once per shopify_order_id.
          // If a second supplier group comes through for the same order,
          // fetch the row we already inserted instead of creating again.
          const shopifyOrderIdStr = String(order.shopifyOrderId);
          let platformOrder;

          if (insertedShopifyOrderIds.has(shopifyOrderIdStr)) {
            // Already created in a previous loop iteration — just fetch it
            platformOrder = await ShopifyOrder.findOne({
              where: { shopify_order_id: shopifyOrderIdStr },
              transaction,
            });
            console.log(`${orderTag}   ♻️  ShopifyOrder already created this tx, reusing id=${platformOrder?.order_id}`);
          } else {
            try {
              platformOrder = await ShopifyOrder.create({
                shopify_order_id: shopifyOrderIdStr,
                shopify_order_number: order.shopifyOrderNumber,
                shopify_order_name: order.shopifyOrderName,
                dropshipper_id: userId,
                supplier_id: group.supplier,
                store_id: normalizedStoreId,
                store_domain: normalizedStoreDomain,
                items_json: group.items,
                shipping_address: order.shippingAddress,
                billing_address: order.billing_address,
                customer_shopify_id: String(order.customer?.id || ""),
                customer_email: order.customerEmail || "",
                customer_phone: order.phone || "",
                customer_first_name: order.shippingAddress?.first_name || "",
                customer_last_name: order.shippingAddress?.last_name || "",
                shipping_method: order.shipping_lines?.[0]?.title || "Standard",
                total_price: totalSellingPrice,
                cost_price: totalCostPrice,
                platform_margin: platformMargin,
                supplier_payout: totalTransferPrice,
                dropshipper_margin: dropshipperMargin,
                payment_method: paymentMethod,
                payment_status: "pending",
                currency: order.currency || "INR",
                note: order.note || "",
                status: "Pending",
                dropshipper_order_status: "Pending",
              }, { transaction });

              insertedShopifyOrderIds.add(shopifyOrderIdStr); // ✅ mark as done
              console.log(`${orderTag}   ✅ ShopifyOrder created id=${platformOrder.order_id}`);
            } catch (err) {
              // ✅ FIX: Even if somehow a race slips through the advisory lock,
              // handle 23505 by fetching the existing row — do NOT return here
              // because that would leave the transaction open and still trigger
              // the 25P02 on bulkCreate in the next iteration.
              if (err.name === 'SequelizeUniqueConstraintError' || err.original?.code === '23505') {
                console.warn(`${orderTag}   ⚠️  ShopifyOrder unique constraint race — fetching existing row`);
                // Transaction is aborted after 23505 — must throw to roll back cleanly
                // There is no safe way to continue; surface as skipped at the outer level
                const skippedErr = new Error("DB unique constraint");
                skippedErr.isSkip = true;
                throw skippedErr;
              }
              console.error(`${orderTag}   ❌ ShopifyOrder.create FAILED`);
              console.error(`${orderTag}      name:      ${err.name}`);
              console.error(`${orderTag}      message:   ${err.message}`);
              console.error(`${orderTag}      PG detail: ${err.original?.detail || 'none'}`);
              console.error(`${orderTag}      PG code:   ${err.original?.code || 'none'}`);
              throw err;
            }
          }

          // Create ShopifyOrderItems (bulk)
          const itemPayload = group.items
            .map((item, index) => {
              const qty = Number(item.quantity || 0);
              if (!Number.isFinite(qty) || qty <= 0) return null;

              const priceNum = Number(item.price);
              const costNum = Number(item.costPrice);
              const lineItemId = String(
                item.shopifyLineItemId ||
                `${order.shopifyOrderId || "unknown"}:${item.shopifyVariantId || item.sku || index}`,
              ).trim();

              if (!lineItemId) return null;

              return {
                order_id: platformOrder.order_id,
                supplier_id: group.supplier || item.supplierId || null,
                product_id: item.productId || null,
                shopify_line_item_id: lineItemId,
                shopify_variant_id: item.shopifyVariantId ? String(item.shopifyVariantId) : null,
                supplier_sku: item.supplierSku || null,
                sku: item.sku || null,
                title: item.title || null,
                variant_title: item.variantTitle || null,
                quantity: qty,
                price: Number.isFinite(priceNum) ? priceNum : 0,
                cost_price: Number.isFinite(costNum) ? costNum : 0,
              };
            })
            .filter(Boolean);

          console.log("itemPayload", itemPayload);

          if (itemPayload.length > 0) {
            // try {
            //   await ShopifyOrderItem.bulkCreate(itemPayload, {
            //     transaction,
            //     ignoreDuplicates: true,
            //   });
            //   console.log(`${orderTag}   ✅ ShopifyOrderItems upserted count=${itemPayload.length}`);
            // } catch (err) {
            //   console.error(`${orderTag}   ❌ ShopifyOrderItem.bulkCreate FAILED`);
            //   console.error(`${orderTag}      name:      ${err.name}`);
            //   console.error(`${orderTag}      message:   ${err.message}`);
            //   console.error(`${orderTag}      PG detail: ${err.original?.detail || 'none'}`);
            //   console.error(`${orderTag}      PG code:   ${err.original?.code   || 'none'}`);
            //   throw err;
            // }

            // Temporarily do one-by-one to find the bad row
            for (const payload of itemPayload) {
              try {
                await ShopifyOrderItem.create(payload, { transaction });
              } catch (err) {
                console.error(`${orderTag} ❌ Failed row:`, JSON.stringify(payload));
                console.error(`${orderTag}    PG code: ${err.original?.code}`);
                console.error(`${orderTag}    PG detail: ${err.original?.detail}`);
                console.error(`${orderTag}    PG message: ${err.original?.message}`);
                throw err;
              }
            }
          } else {
            console.warn(`${orderTag}   ⚠️  No valid line items available for ShopifyOrderItem insert`);
          }

          createdOrders.push(platformOrder.order_id);
        }

        console.log(`${orderTag} ✅ Committing transaction`);
        return {
          shopifyOrderId: order.shopifyOrderId,
          shopifyOrderNumber: order.shopifyOrderNumber,
          status: "created",
          platformOrderIds: createdOrders,
          supplierGroups,
        };

      }); // transaction auto-commits here

      results.push(result);

      // Fire-and-forget notifications AFTER commit
      if (result.status === "created" && result.supplierGroups) {
        for (const [, group] of Object.entries(result.supplierGroups)) {
          Supplier.findOne({ where: { supplier_id: group.supplier } })
            .then(s => s && notifySupplier({ supplier_id: group.supplier }, s))
            .catch(err => console.warn(`${orderTag} Supplier notify failed:`, err.message));
        }
        notifyDropshipper({ userId }, dropshipperUser)
          .catch(err => console.warn(`${orderTag} Dropshipper notify failed:`, err.message));
      }

    } catch (err) {
      // ✅ FIX: Handle the isSkip sentinel thrown from the unique-constraint
      // race inside the transaction (transaction is already rolled back by PG).
      if (err.isSkip) {
        console.warn(`${orderTag} ⚠️  Order skipped due to DB unique constraint race`);
        results.push({
          shopifyOrderId: order.shopifyOrderId,
          shopifyOrderNumber: order.shopifyOrderNumber,
          status: "skipped",
          message: "DB unique constraint",
        });
      } else {
        console.error(`\n${orderTag} ❌ ROLLED BACK`);
        console.error(`${orderTag}    name:      ${err.name}`);
        console.error(`${orderTag}    message:   ${err.message}`);
        console.error(`${orderTag}    PG detail: ${err.original?.detail || 'none'}`);
        console.error(`${orderTag}    PG code:   ${err.original?.code || 'none'}`);
        results.push({
          shopifyOrderId: order.shopifyOrderId,
          shopifyOrderNumber: order.shopifyOrderNumber,
          status: "error",
          message: err.message,
        });
      }
    } finally {
      // ── Always release advisory lock ────────────────────────────────
      await sequelize.query(`SELECT pg_advisory_unlock(${lockKey})`);
      console.log(`${orderTag} 🔓 Advisory lock released`);
    }
  }

  return results;
};

export const syncShopifyOrderFromWebhook = async ({
  topic,
  payload,
  store,
}) => {
  const normalizedTopic = String(topic || "").trim().toLowerCase();
  const shopifyOrderId = String(payload?.id || "").trim();

  if (!shopifyOrderId) {
    return {
      success: false,
      message: "Shopify order id is missing in webhook payload",
      found: false,
      updated: 0,
    };
  }

  const matchingOrders = await ShopifyOrder.findAll({
    where: { shopify_order_id: shopifyOrderId },
  });

  if (!matchingOrders.length) {
    return {
      success: true,
      found: false,
      updated: 0,
      message: "Order not found in local DB for webhook update",
      topic: normalizedTopic,
      shopify_order_id: shopifyOrderId,
    };
  }

  const normalizedStoreDomain = normalizeShopDomain(
    store?.store_url || payload?.source_name || "",
  );
  const fulfillmentStatus = toNullableText(payload?.fulfillment_status);
  const paymentMethod =
    String(payload?.financial_status || "").trim().toLowerCase() === "pending"
      ? "COD"
      : "Prepaid";

  let updatedCount = 0;
  for (const order of matchingOrders) {
    const previousStatus = String(order.status || "").trim();
    const statusPatch = deriveWebhookOrderStatuses({
      topic: normalizedTopic,
      payload,
      currentStatus: previousStatus,
      currentDropshipperStatus: String(order.dropshipper_order_status || "").trim(),
    });

    const shippingAddress = payload?.shipping_address || null;
    const billingAddress = payload?.billing_address || null;
    const customer = payload?.customer || {};

    const updatePatch = {
      shopify_order_number: payload?.order_number ?? order.shopify_order_number,
      shopify_order_name: payload?.name ?? order.shopify_order_name,
      status: statusPatch.status,
      dropshipper_order_status: statusPatch.dropshipperStatus,
      payment_method: paymentMethod,
      payment_status: derivePaymentStatusUpdate(
        payload?.financial_status,
        order.payment_status,
      ),
      total_price:
        payload?.total_price !== undefined && payload?.total_price !== null
          ? Number(payload.total_price) || 0
          : order.total_price,
      currency: toNullableText(payload?.currency) || order.currency,
      note: payload?.note ?? order.note,
      shipping_address: shippingAddress,
      billing_address: billingAddress,
      customer_shopify_id:
        toNullableText(customer?.id) || toNullableText(order.customer_shopify_id),
      customer_email:
        toNullableText(payload?.email) ||
        toNullableText(customer?.email) ||
        toNullableText(order.customer_email),
      customer_phone:
        toNullableText(payload?.phone) ||
        toNullableText(shippingAddress?.phone) ||
        toNullableText(customer?.phone) ||
        toNullableText(order.customer_phone),
      customer_first_name:
        toNullableText(shippingAddress?.first_name) ||
        toNullableText(customer?.first_name) ||
        toNullableText(order.customer_first_name),
      customer_last_name:
        toNullableText(shippingAddress?.last_name) ||
        toNullableText(customer?.last_name) ||
        toNullableText(order.customer_last_name),
      shipping_method:
        toNullableText(payload?.shipping_lines?.[0]?.title) ||
        toNullableText(order.shipping_method),
      fulfillment_status: fulfillmentStatus || order.fulfillment_status || null,
      shopify_raw_payload: payload || null,
    };

    if (!order.store_id && store?.storeId) {
      updatePatch.store_id = store.storeId;
    }
    if (!order.store_domain && normalizedStoreDomain) {
      updatePatch.store_domain = normalizedStoreDomain;
    }

    await order.update(updatePatch);
    if (updatePatch.status === "Dispatched" && previousStatus !== "Dispatched") {
      await applyLateDispatchPenaltyIfEligible(order, {
        dispatchedAt: new Date(),
      });
    }
    updatedCount += 1;
  }

  return {
    success: true,
    found: true,
    updated: updatedCount,
    topic: normalizedTopic,
    shopify_order_id: shopifyOrderId,
  };
};

export const getShopifyProductHistoryService = async (userId) => {
  try {
    const history = await ShopifyProduct.findAll({
      where: { user_id: userId },
      order: [['shopify_updated_at', 'DESC']]
    });

    return { success: true, data: history };

  } catch (error) {
    console.error("Error fetching Shopify product history:", error);
    throw error;
  }
}


export const getShopifyOrdersService = async (req, userId) => {
  try {
    const { status } = req.query;

    let where = {};
    if (status && ["Pending", "Confirmed", "Shipped", "In_Transit", "Closed", "Cancelled", "Refunded"].includes(status)) {
      where.dropshipper_order_status = status;
    }
    const orders = await ShopifyOrder.findAll({
      where: { dropshipper_id: userId, ...where },
      order: [['created_at', 'DESC']]
    });



    return { success: true, data: orders };

  } catch (error) {
    console.error("Error fetching Shopify orders:", error);
    throw error;
  }
}

export const getShopifyOrdersByStatusService = async (userId, status, { page = 1, limit = 20 } = {}) => {
  try {
    const offset = (page - 1) * limit;
    const where = { dropshipper_id: userId, dropshipper_order_status: status };
    const count = Number(await ShopifyOrder.count({ where })) || 0;
    const rows = await ShopifyOrder.findAll({
      where,
      order: [['created_at', 'DESC']],
      limit,
      offset,
    });

    return {
      success: true,
      data: rows,
      pagination: {
        page,
        limit,
        totalItems: count,
        totalPages: Math.ceil(count / limit),
      },
    };

  } catch (error) {
    console.error(`Error fetching Shopify orders with status ${status}:`, error);
    throw error;
  }
}
