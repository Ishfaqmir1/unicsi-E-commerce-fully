import {
  Supplier,
  Product,
  ProductVariant,
  ProductImage,
  Warehouse,
  Inventory,
  SupplierPricing,
  Reseller,
  Order,
  supplier_gst_details,
  supplier_bank_details,
  SupplierKyc,
  CourierPartner,
  CourierServiceability,
  CourierRateCard,
  AwbPool,
  Category,
  reseller_bank_details,
  reseller_gst_details,
  reseller_profile_details,
  ShopifyOrder,
  ShopifyOrderItem,
  ShopifyOrderStatusHistory,
  NdrCase,
  LedgerEntry,
  ProductVideo,
  AccessRole,
  ReturnOrder,
  ReturnStatusHistory,
  DropshipperKyc,
  DropshipperSourceRequest,
  SupportTicket
} from "../models/index.js";

import User from "../models/User.js";

/* =========================
   SUPPLIER RELATIONS
========================= */

// Supplier → Product
Supplier.hasMany(Product, {
  foreignKey: "supplier_id",
  as: "products",
});
Product.belongsTo(Supplier, {
  foreignKey: "supplier_id",
  as: "supplier",
});

// Supplier → Warehouse
Supplier.hasMany(Warehouse, {
  foreignKey: "supplier_id",
  as: "warehouses",
});
Warehouse.belongsTo(Supplier, {
  foreignKey: "supplier_id",
  as: "supplier",
});

// Supplier → GST
Supplier.hasOne(supplier_gst_details, {
  foreignKey: "supplier_id",
  as: "gst_details",
});
supplier_gst_details.belongsTo(Supplier, {
  foreignKey: "supplier_id",
});

// Supplier → Bank
Supplier.hasOne(supplier_bank_details, {
  foreignKey: "supplier_id",
  as: "bank_details",
});
supplier_bank_details.belongsTo(Supplier, {
  foreignKey: "supplier_id",
});

// Supplier → KYC
Supplier.hasOne(SupplierKyc, {
  foreignKey: "supplier_id",
  as: "kyc_details",
});
SupplierKyc.belongsTo(Supplier, {
  foreignKey: "supplier_id",
});

// Supplier -> Support Tickets
Supplier.hasMany(SupportTicket, {
  foreignKey: "supplier_id",
  as: "support_tickets",
});
SupportTicket.belongsTo(Supplier, {
  foreignKey: "supplier_id",
  as: "supplier",
});


/* =========================
   PRODUCT RELATIONS
========================= */

// Product → Category
Product.belongsTo(Category, {
  foreignKey: "category_id",
  as: "category",
  targetKey: "id",
  constraints: false,
});
Category.hasMany(Product, {
  foreignKey: "category_id",
  as: "products",
  constraints: false,
});

// Category self relation
Category.belongsTo(Category, {
  as: "parent",
  foreignKey: "parent_id",
});
Category.hasMany(Category, {
  as: "children",
  foreignKey: "parent_id",
});

// Product → Variants
// Product -> Source Request (optional mapping for sourced products)
Product.hasMany(ProductVariant, {
  foreignKey: "product_id",
  as: "variants",
});
ProductVariant.belongsTo(Product, {
  foreignKey: "product_id",
  as: "product",
});

// Product → Images
Product.hasMany(ProductImage, {
  foreignKey: "product_id",
  as: "images",
});
ProductImage.belongsTo(Product, {
  foreignKey: "product_id",
  as: "product",
});

Product.hasMany(ProductVideo, {
  foreignKey: "product_id",
  as: "videos",
});
ProductVideo.belongsTo(Product, {
  foreignKey: "product_id",
  as: "product",
});



/* =========================
   VARIANT RELATIONS
========================= */

// Variant → Inventory
ProductVariant.hasMany(Inventory, {
  foreignKey: "variant_id",
  as: "inventory",
});
Inventory.belongsTo(ProductVariant, {
  foreignKey: "variant_id",
  as: "variant",
});

// Variant → Pricing
ProductVariant.hasOne(SupplierPricing, {
  foreignKey: "variant_id",
  as: "pricing",
});
SupplierPricing.belongsTo(ProductVariant, {
  foreignKey: "variant_id",
  as: "variant",
});


/* =========================
   USER & RESELLER
========================= */

// User ↔ Reseller
User.hasMany(Reseller, {
  foreignKey: "user_id",
  as: "resellers",
});
Reseller.belongsTo(User, {
  foreignKey: "user_id",
  as: "user",
});

// Reseller → Orders
Reseller.hasMany(Order, {
  foreignKey: "reseller_id",
  as: "orders",
});
Order.belongsTo(Reseller, {
  foreignKey: "reseller_id",
  as: "reseller",
});

// User → Reseller Bank
User.hasOne(reseller_bank_details, {
  foreignKey: "user_id",
  as: "bank_details",
});
reseller_bank_details.belongsTo(User, {
  foreignKey: "user_id",
  as: "user",
});

// User → Reseller GST
User.hasOne(reseller_gst_details, {
  foreignKey: "user_id",
  as: "gst_details",
});
reseller_gst_details.belongsTo(User, {
  foreignKey: "user_id",
  as: "user",
});

AccessRole.hasMany(User, {
  foreignKey: "admin_role_id",
  as: "members",
  constraints: false,
});
User.belongsTo(AccessRole, {
  foreignKey: "admin_role_id",
  as: "accessRole",
  constraints: false,
});

// User → Reseller Profile
User.hasOne(reseller_profile_details, {
  foreignKey: "user_id",
  as: "profile_details",
});
reseller_profile_details.belongsTo(User, {
  foreignKey: "user_id",
  as: "user",
});

// User → Dropshipper KYC
User.hasOne(DropshipperKyc, {
  foreignKey: "user_id",
  as: "kyc_details",
});
DropshipperKyc.belongsTo(User, {
  foreignKey: "user_id",
  as: "user",
});


/* =========================
   COURIER SYSTEM
========================= */

// Courier → Serviceability
CourierPartner.hasMany(CourierServiceability, {
  foreignKey: "courier_id",
  as: "serviceability",
});
CourierServiceability.belongsTo(CourierPartner, {
  foreignKey: "courier_id",
  as: "courier",
});

// Courier → Rate Cards
CourierPartner.hasMany(CourierRateCard, {
  foreignKey: "courier_id",
  as: "rate_cards",
});
CourierRateCard.belongsTo(CourierPartner, {
  foreignKey: "courier_id",
  as: "courier",
});

// Courier → AWB Pool
CourierPartner.hasMany(AwbPool, {
  foreignKey: "courier_id",
  as: "awb_pool",
});
AwbPool.belongsTo(CourierPartner, {
  foreignKey: "courier_id",
  as: "courier",
});

// models/associations.js
ShopifyOrder.hasMany(ShopifyOrderItem,          { foreignKey: "order_id", as: "items",          onDelete: "CASCADE" });
ShopifyOrder.hasMany(ShopifyOrderStatusHistory, { foreignKey: "order_id", as: "statusHistory",  onDelete: "CASCADE" });
  
ShopifyOrderItem.belongsTo(ShopifyOrder,        { foreignKey: "order_id" });
ShopifyOrderStatusHistory.belongsTo(ShopifyOrder  , { foreignKey: "order_id" });

// NdrCase → ShopifyOrderItem
ShopifyOrderItem.hasMany(NdrCase, { foreignKey: "order_item_id", sourceKey: "item_id", as: "ndr_cases" });
NdrCase.belongsTo(ShopifyOrderItem, { foreignKey: "order_item_id", targetKey: "item_id", as: "order_item" });

// Supplier ↔ ShopifyOrder
Supplier.hasMany(ShopifyOrder, { foreignKey: "supplier_id", as: "shopifyOrders" });
ShopifyOrder.belongsTo(Supplier, { foreignKey: "supplier_id", as: "supplier" });

/* =========================
   RETURN ORDER RELATIONS
========================= */

// ShopifyOrder → ReturnOrders
ShopifyOrder.hasMany(ReturnOrder, { foreignKey: "order_id", as: "returns" });
ReturnOrder.belongsTo(ShopifyOrder, { foreignKey: "order_id", as: "order" });

// ShopifyOrderItem → ReturnOrders
ShopifyOrderItem.hasMany(ReturnOrder, { foreignKey: "order_item_id", sourceKey: "item_id", as: "returns" });
ReturnOrder.belongsTo(ShopifyOrderItem, { foreignKey: "order_item_id", targetKey: "item_id", as: "order_item" });

// ReturnOrder → ReturnStatusHistory
ReturnOrder.hasMany(ReturnStatusHistory, { foreignKey: "return_id", as: "status_history", onDelete: "CASCADE" });
ReturnStatusHistory.belongsTo(ReturnOrder, { foreignKey: "return_id", as: "return_order" });

// Supplier → ReturnOrders
Supplier.hasMany(ReturnOrder, { foreignKey: "supplier_id", as: "returnOrders" });
ReturnOrder.belongsTo(Supplier, { foreignKey: "supplier_id", as: "supplier" });

