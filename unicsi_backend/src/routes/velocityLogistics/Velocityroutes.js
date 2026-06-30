import express from "express";
import {
  createVelocityWarehouse,
  checkVelocityServiceability,
  createVelocityForwardShipment,
  createVelocityForwardOrder,
  assignVelocityForwardCourier,
  createVelocityReverseShipment,
  createVelocityReverseOrder,
  assignVelocityReverseCourier,
  cancelVelocityOrder,
  trackVelocityOrders,
  getVelocitySummaryReport,
  getVelocityRates,
  getVelocityShipments,
  getVelocityReturns,
  initiateVelocityReattempt,
  initiateVelocityRTO,
} from "../../services/velocityLogistics.js";
import { ShopifyOrder, BulkOrderUpload, NdrCase, Notification } from "../../models/index.js";
import { applyLateDispatchPenaltyIfEligible } from "../../services/penaltyService.js";
import { Op } from "sequelize";
import sequelize from "../../config/database.js";

const router = express.Router();

// ─── Helper ───────────────────────────────────────────────────────────────────
const validateFields = (body, required) => {
  return required.filter((field) => {
    const keys = field.split(".");
    let val = body;
    for (const k of keys) val = val?.[k];
    return val === undefined || val === null || val === "";
  });
};

// g

// ─── POST /api/velocity/warehouse ─────────────────────────────────────────────
router.post("/warehouse", async (req, res) => {
  const missing = validateFields(req.body, [
    "name",
    "phone_number",
    "email",
    "contact_person",
    "address_attributes.street_address",
    "address_attributes.zip",
    "address_attributes.city",
    "address_attributes.state",
    "address_attributes.country",
  ]);
  if (missing.length) {
    return res.status(400).json({
      success: false,
      message: `Missing required fields: ${missing.join(", ")}`,
    });
  }

  try {
    const result = await createVelocityWarehouse(req.body);
    return res
      .status(201)
      .json({ success: true, warehouse_id: result.warehouse_id });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/serviceability ───────────────────────────────────────
router.post("/serviceability", async (req, res) => {
  const missing = validateFields(req.body, [
    "from",
    "to",
    "payment_mode",
    "shipment_type",
  ]);
  if (missing.length) {
    return res.status(400).json({
      success: false,
      message: `Missing required fields: ${missing.join(", ")}`,
    });
  }

  try {
    const result = await checkVelocityServiceability(req.body);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/couriers/available ────────────────────────────────────
// Combined serviceability + rates lookup for courier selection UI
router.post("/couriers/available", async (req, res) => {
  const { origin_pincode, destination_pincode, dead_weight, length, width, height, payment_mode, shipment_value } = req.body;

  if (!origin_pincode || !destination_pincode) {
    return res.status(400).json({
      success: false,
      message: "origin_pincode and destination_pincode are required",
    });
  }

  try {
    const [serviceability, rates] = await Promise.all([
      checkVelocityServiceability({
        from: origin_pincode,
        to: destination_pincode,
        payment_mode: payment_mode || "prepaid",
        shipment_type: "forward",
      }),
      getVelocityRates({
        journey_type: "forward",
        origin_pincode,
        destination_pincode,
        dead_weight: dead_weight || 1,
        length: length || 10,
        width: width || 10,
        height: height || 10,
        payment_method: payment_mode || "prepaid",
        shipment_value: shipment_value || 0,
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: { serviceability, rates },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.response?.data || error.message,
    });
  }
});

router.post("/upload-bulk-order/shipment/forward", async (req, res) => {
  const missing = validateFields(req.body, [
    "order_id",
    "order_date",
    "billing_customer_name",
    "billing_address",
    "billing_city",
    "billing_pincode",
    "billing_state",
    "billing_country",
    "billing_phone",
    "order_items",
    "payment_method",
    "sub_total",
    "length",
    "breadth",
    "height",
    "weight",
    "pickup_location",
    "warehouse_id",
  ]);

  if (missing.length) {
    console.warn(
      `[shipment/forward] Order ${req.body.order_id || "unknown"} — missing fields:`,
      missing,
    );
    return res.status(400).json({
      success: false,
      message: `Missing required fields: ${missing.join(", ")}`,
      missing_fields: missing,
    });
  }

  try {
    const result = await createVelocityForwardShipment(req.body);

    if (result.status !== 1) {
      console.warn(
        `[shipment/forward] Velocity API rejected order ${req.body.order_id}:`,
        JSON.stringify(result),
      );
      return res.status(400).json({
        success: false,
        message:
          result.message ||
          "Shipment creation failed — courier rejected the request",
        data: result,
      });
    }

    const shipmentData = result.payload;

    const updateData = {
      tracking_number: shipmentData.awb_code,
      tracking_carrier: shipmentData.courier_name,
      tracking_url: shipmentData.tracking_url || "",
      awb_code: shipmentData.awb_code,

      velocity_order_id: shipmentData.order_id,
      shipment_id: shipmentData.shipment_id,
      courier_company_id: shipmentData.courier_company_id,

      assigned_date_time: shipmentData.assigned_date_time?.date,
      applied_weight: shipmentData.applied_weight,

      shipping_charges: shipmentData.charges?.frwd_charges?.shipping_charges,
      cod_charges: shipmentData.charges?.frwd_charges?.cod_charges,
      rto_charges: shipmentData.charges?.rto_charges?.rto_charges,

      label_url: shipmentData.label_url,
      manifest_url: shipmentData.manifest_url,
      routing_code: shipmentData.routing_code,
      rto_routing_code: shipmentData.rto_routing_code,
      pickup_token_number: shipmentData.pickup_token_number,

      status: "Dispatched",
      dropshipper_order_status: "Shipped",
    };

    // console.log("Updating bulk order with shipment data:", updateData);
    // console.log(
    //   "Updating bulk order with shipment data request body object",
    //   req.body.order_id,
    // );
    // return;
    console.log("updatedRows", req.body.order_id);
    const updateResult = await BulkOrderUpload.update(updateData, {
      where: { order_id: req.body.order_id },
    });

    console.log("updateResult", updateResult); // debug

    // For UUID primary key models, check differently
    const updatedOrder = await BulkOrderUpload.findOne({
      where: { order_id: req.body.order_id },
    });

    if (!updatedOrder) {
      return res.status(404).json({
        success: false,
        message: "Bulk order not found in database",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Shipment created and bulk order updated successfully",
      data: {
        shipment: shipmentData,
        order: updatedOrder,
      },
    });
  } catch (error) {
    const velocityData = error.velocityError || error.response?.data;
    console.error(
      "Shipment creation error:",
      JSON.stringify(velocityData, null, 2) || error.message,
    );

    const statusCode = error.response?.status || 500;
    return res.status(statusCode === 422 ? 422 : 500).json({
      success: false,
      message:
        velocityData?.meta?.message || velocityData?.message || error.message,
      errors: velocityData?.meta?.errors || velocityData?.errors || null,
    });
  }
});

// ─── POST /api/velocity/shipment/forward ─────────────────────────────────────
// Creates order + assigns courier in a single step
// router.post("/shipment/forward", async (req, res) => {
//   const missing = validateFields(req.body, [
//     "order_id", "order_date", "billing_customer_name", "billing_address",
//     "billing_city", "billing_pincode", "billing_state", "billing_country",
//     "billing_phone", "order_items", "payment_method", "sub_total",
//     "length", "breadth", "height", "weight", "pickup_location", "warehouse_id",
//   ]);
//   if (missing.length) {
//     return res.status(400).json({ success: false, message: `Missing required fields: ${missing.join(", ")}` });
//   }

//   try {
//     const result = await createVelocityForwardShipment(req.body);
//     return res.status(201).json({ success: true, data: result.payload });
//   } catch (error) {
//     return res.status(500).json({ success: false, message: error.response?.data || error.message });
//   }
// });

// ─── POST /api/velocity/order/forward ────────────────────────────────────────
// Step 1: Create order only (no courier assignment)
// router.post("/order/forward", async (req, res) => {
//   const missing = validateFields(req.body, [
//     "order_id", "order_date", "billing_customer_name", "billing_address",
//     "billing_city", "billing_pincode", "billing_state", "billing_country",
//     "billing_phone", "order_items", "payment_method", "sub_total",
//     "length", "breadth", "height", "weight", "pickup_location", "warehouse_id",
//   ]);
//   if (missing.length) {
//     return res.status(400).json({ success: false, message: `Missing required fields: ${missing.join(", ")}` });
//   }

//   try {
//     const result = await createVelocityForwardOrder(req.body);
//     return res.status(201).json({ success: true, data: result.payload });
//   } catch (error) {
//     return res.status(500).json({ success: false, message: error.response?.data || error.message });
//   }
// });

router.post("/shipment/forward", async (req, res) => {
  const missing = validateFields(req.body, [
    "order_id",
    "order_date",
    "billing_customer_name",
    "billing_address",
    "billing_city",
    "billing_pincode",
    "billing_state",
    "billing_country",
    "billing_phone",
    "order_items",
    "payment_method",
    "sub_total",
    "length",
    "breadth",
    "height",
    "weight",
    "pickup_location",
    "warehouse_id",
  ]);

  if (missing.length) {
    console.warn(
      `[shipment/forward] Order ${req.body.order_id || "unknown"} — missing fields:`,
      missing,
    );
    return res.status(400).json({
      success: false,
      message: `Missing required fields: ${missing.join(", ")}`,
      missing_fields: missing,
    });
  }

  try {
    const result = await createVelocityForwardShipment(req.body);

    if (result.status !== 1) {
      console.warn(
        `[shipment/forward] Velocity API rejected order ${req.body.order_id}:`,
        JSON.stringify(result),
      );
      return res.status(400).json({
        success: false,
        message:
          result.message ||
          "Shipment creation failed — courier rejected the request",
        data: result,
      });
    }

    const shipmentData = result.payload;

    // Clean update using dedicated fields
    const updateData = {
      // Tracking info
      tracking_number: shipmentData.awb_code,
      tracking_carrier: shipmentData.courier_name,
      tracking_url: shipmentData.tracking_url || "",
      awb_code: shipmentData.awb_code,

      // Velocity specific
      velocity_order_id: shipmentData.order_id,
      shipment_id: shipmentData.shipment_id,
      courier_company_id: shipmentData.courier_company_id,

      // Shipping details
      assigned_date_time: shipmentData.assigned_date_time?.date,
      applied_weight: shipmentData.applied_weight,

      // Charges
      shipping_charges: shipmentData.charges?.frwd_charges?.shipping_charges,
      cod_charges: shipmentData.charges?.frwd_charges?.cod_charges,
      rto_charges: shipmentData.charges?.rto_charges?.rto_charges,

      // URLs and codes
      label_url: shipmentData.label_url,
      manifest_url: shipmentData.manifest_url,
      routing_code: shipmentData.routing_code,
      rto_routing_code: shipmentData.rto_routing_code,
      pickup_token_number: shipmentData.pickup_token_number,

      // Update status
      status: "Dispatched",
      dropshipper_order_status: "Shipped",
    };

    console.log("Updating order with shipment data:", updateData);

    const [updatedRows] = await ShopifyOrder.update(updateData, {
      where: { order_id: req.body.order_id },
    });

    if (updatedRows === 0) {
      // Fallback: check BulkOrderUpload table (manual/CSV orders)
      const bulkUpdateData = {
        tracking_number: shipmentData.awb_code,
        tracking_carrier: shipmentData.courier_name,
        tracking_url: shipmentData.tracking_url || "",
        awb_code: shipmentData.awb_code,
        velocity_order_id: shipmentData.order_id,
        shipment_id: shipmentData.shipment_id,
        courier_company_id: shipmentData.courier_company_id,
        label_url: shipmentData.label_url,
        status: "Dispatched",
        dropshipper_order_status: "Shipped",
      };

      const [bulkUpdatedRows] = await BulkOrderUpload.update(bulkUpdateData, {
        where: { order_id: req.body.order_id }
      });

      if (bulkUpdatedRows === 0) {
        return res.status(404).json({ 
          success: false, 
          message: "Order not found in database" 
        });
      }

      const updatedBulkOrder = await BulkOrderUpload.findOne({
        where: { order_id: req.body.order_id }
      });

      return res.status(201).json({ 
        success: true, 
        message: "Shipment created and manual order updated successfully",
        data: {
          shipment: shipmentData,
          order: updatedBulkOrder
        }
      });
    }

    const updatedOrder = await ShopifyOrder.findOne({
      where: { order_id: req.body.order_id },
    });
    if (updatedOrder) {
      await applyLateDispatchPenaltyIfEligible(updatedOrder, {
        dispatchedAt: new Date(),
      });
    }

    return res.status(201).json({
      success: true,
      message: "Shipment created and order updated successfully",
      data: {
        shipment: shipmentData,
        order: updatedOrder,
      },
    });
  } catch (error) {
    const velocityData = error.velocityError || error.response?.data;
    console.error(
      "Shipment creation error:",
      JSON.stringify(velocityData, null, 2) || error.message,
    );

    const statusCode = error.response?.status || 500;
    return res.status(statusCode === 422 ? 422 : 500).json({
      success: false,
      message:
        velocityData?.meta?.message || velocityData?.message || error.message,
      errors: velocityData?.meta?.errors || velocityData?.errors || null,
    });
  }
});

// ─── POST /api/velocity/order/forward/assign-courier ─────────────────────────
// Step 2: Assign courier to an existing forward order
router.post("/order/forward/assign-courier", async (req, res) => {
  const { shipment_id, carrier_id } = req.body;

  if (!shipment_id) {
    return res
      .status(400)
      .json({ success: false, message: "shipment_id is required" });
  }

  try {
    const result = await assignVelocityForwardCourier(shipment_id, carrier_id);
    return res.status(200).json({ success: true, data: result.payload });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/shipment/reverse ─────────────────────────────────────
// Creates return order + assigns courier in a single step
router.post("/shipment/reverse", async (req, res) => {
  const missing = validateFields(req.body, [
    "order_id",
    "order_date",
    "pickup_customer_name",
    "pickup_address",
    "pickup_city",
    "pickup_state",
    "pickup_country",
    "pickup_pincode",
    "pickup_phone",
    "shipping_customer_name",
    "shipping_address",
    "shipping_city",
    "shipping_state",
    "shipping_country",
    "shipping_pincode",
    "shipping_phone",
    "order_items",
    "payment_method",
    "sub_total",
    "length",
    "breadth",
    "height",
    "weight",
    "warehouse_id",
  ]);
  if (missing.length) {
    return res.status(400).json({
      success: false,
      message: `Missing required fields: ${missing.join(", ")}`,
    });
  }

  try {
    const result = await createVelocityReverseShipment(req.body);
    return res.status(201).json({ success: true, data: result.payload });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/order/reverse ────────────────────────────────────────
// Step 1: Create return order only
router.post("/order/reverse", async (req, res) => {
  try {
    const result = await createVelocityReverseOrder(req.body);
    return res.status(201).json({ success: true, data: result.payload });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/order/reverse/assign-courier ─────────────────────────
// Step 2: Assign courier to an existing return order
router.post("/order/reverse/assign-courier", async (req, res) => {
  const { return_id, warehouse_id, carrier_id } = req.body;

  if (!return_id || !warehouse_id) {
    return res.status(400).json({
      success: false,
      message: "return_id and warehouse_id are required",
    });
  }

  try {
    const result = await assignVelocityReverseCourier(
      return_id,
      warehouse_id,
      carrier_id,
    );
    return res.status(200).json({ success: true, data: result.payload });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/cancel ────────────────────────────────────────────────
router.post("/cancel", async (req, res) => {
  const { awbs } = req.body;

  if (!awbs || !Array.isArray(awbs) || awbs.length === 0) {
    return res
      .status(400)
      .json({ success: false, message: "awbs must be a non-empty array" });
  }
  if (awbs.length > 50) {
    return res
      .status(400)
      .json({ success: false, message: "Maximum 50 AWBs allowed per request" });
  }

  try {
    const result = await cancelVelocityOrder(awbs);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/track ─────────────────────────────────────────────────
router.post("/track", async (req, res) => {
  const { awbs } = req.body;

  if (!awbs || !Array.isArray(awbs) || awbs.length === 0) {
    return res
      .status(400)
      .json({ success: false, message: "awbs must be a non-empty array" });
  }

  try {
    const result = await trackVelocityOrders(awbs);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/reports ───────────────────────────────────────────────
router.post("/reports", async (req, res) => {
  const { start_date_time, end_date_time, shipment_type } = req.body;

  if (!start_date_time || !end_date_time || !shipment_type) {
    return res.status(400).json({
      success: false,
      message: "start_date_time, end_date_time, and shipment_type are required",
    });
  }
  if (!["forward", "return"].includes(shipment_type)) {
    return res.status(400).json({
      success: false,
      message: "shipment_type must be 'forward' or 'return'",
    });
  }

  try {
    const result = await getVelocitySummaryReport(
      start_date_time,
      end_date_time,
      shipment_type,
    );
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/rates ─────────────────────────────────────────────────
router.post("/rates", async (req, res) => {
  const missing = validateFields(req.body, [
    "journey_type",
    "origin_pincode",
    "destination_pincode",
    "dead_weight",
    "length",
    "width",
    "height",
  ]);
  if (missing.length) {
    return res.status(400).json({
      success: false,
      message: `Missing required fields: ${missing.join(", ")}`,
    });
  }

  const { journey_type, payment_method, shipment_value } = req.body;
  if (journey_type === "forward" && !payment_method) {
    return res.status(400).json({
      success: false,
      message: "payment_method is required for forward shipments",
    });
  }
  if (payment_method === "cod" && !shipment_value) {
    return res.status(400).json({
      success: false,
      message: "shipment_value is required for COD shipments",
    });
  }

  try {
    const result = await getVelocityRates(req.body);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/shipments ─────────────────────────────────────────────
router.post("/shipments", async (req, res) => {
  try {
    const result = await getVelocityShipments(req.body);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/returns ───────────────────────────────────────────────
router.post("/returns", async (req, res) => {
  try {
    const result = await getVelocityReturns(req.body);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: error.response?.data || error.message });
  }
});

// ─── POST /api/velocity/ndr/reattempt ─────────────────────────────────────────
router.post("/ndr/reattempt", async (req, res) => {
  const { awb, ...options } = req.body;

  if (!awb) {
    return res.status(400).json({ success: false, message: "awb is required" });
  }

  try {
    const result = await initiateVelocityReattempt(awb, options);

    // Update local NdrCase status to reattempt with audit trail
    const [updatedCount] = await NdrCase.update(
      {
        status: "reattempt",
        customer_response: "confirmed",
        remarks: sequelize.literal(`COALESCE(remarks, '') || E'\n---\n[' || NOW() || '] Supplier initiated reattempt via carrier${options.comments ? `. Comments: ${options.comments.replace(/'/g, "''")}` : ""}'`),
      },
      { where: { awb, status: { [Op.in]: ["created", "action_pending"] } } }
    );

    // Notify dropshipper
    if (updatedCount > 0) {
      const order = await ShopifyOrder.findOne({ where: { tracking_number: awb }, attributes: ["order_id", "dropshipper_id", "shopify_order_name"] });
      if (order?.dropshipper_id) {
        Notification.create({ user_id: order.dropshipper_id, user_type: "RESELLER", title: "NDR – Reattempt Initiated", message: `Supplier initiated reattempt for order #${order.shopify_order_name || order.order_id} (AWB: ${awb})`, type: "NDR", reference_id: order.order_id, reference_type: "SHOPIFY_ORDER" }).catch(e => console.error("NDR notif error:", e.message));
      }
    }

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    const errData = error.response?.data;
    const errMsg = errData?.meta?.message || errData?.message || (typeof errData === 'string' ? errData : error.message);
    const statusCode = error.response?.status || 500;
    return res
      .status(statusCode)
      .json({ success: false, message: errMsg });
  }
});

// ─── POST /api/velocity/ndr/rto ───────────────────────────────────────────────
router.post("/ndr/rto", async (req, res) => {
  const { awb } = req.body;

  if (!awb) {
    return res.status(400).json({ success: false, message: "awb is required" });
  }

  try {
    const result = await initiateVelocityRTO(awb);

    // Update local NdrCase status to rto with audit trail
    const [updatedCount] = await NdrCase.update(
      {
        status: "rto",
        customer_response: "cancelled",
        remarks: sequelize.literal(`COALESCE(remarks, '') || E'\n---\n[' || NOW() || '] Supplier initiated RTO via carrier'`),
      },
      { where: { awb, status: { [Op.in]: ["created", "action_pending", "reattempt"] } } }
    );

    // Notify dropshipper
    if (updatedCount > 0) {
      const order = await ShopifyOrder.findOne({ where: { tracking_number: awb }, attributes: ["order_id", "dropshipper_id", "shopify_order_name"] });
      if (order?.dropshipper_id) {
        Notification.create({ user_id: order.dropshipper_id, user_type: "RESELLER", title: "NDR – RTO Initiated", message: `Supplier initiated RTO for order #${order.shopify_order_name || order.order_id} (AWB: ${awb})`, type: "NDR", reference_id: order.order_id, reference_type: "SHOPIFY_ORDER" }).catch(e => console.error("NDR notif error:", e.message));
      }
    }

    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    const errData = error.response?.data;
    const errMsg = errData?.meta?.message || errData?.message || (typeof errData === 'string' ? errData : error.message);
    const statusCode = error.response?.status || 500;
    return res
      .status(statusCode)
      .json({ success: false, message: errMsg });
  }
});

export default router;
