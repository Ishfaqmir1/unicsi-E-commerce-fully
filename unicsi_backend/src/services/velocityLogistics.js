import axios from "axios";

const VELOCITY_BASE_URL = process.env.VELOCITY_BASE_URL || "https://shazam.velocity.in";

// ─── Auth Helper ─────────────────────────────────────────────────────────────
// Token is valid for 24hrs. Cache it in memory to avoid repeated auth calls.
let cachedToken = null;
let tokenExpiresAt = null;

export const getVelocityToken = async () => {
  const now = new Date();

  if (cachedToken && tokenExpiresAt && new Date(tokenExpiresAt) > now) {
    return cachedToken;
  }

  const response = await axios.post(
    `${VELOCITY_BASE_URL}/custom/api/v1/auth-token`,
    {
      username: process.env.VELOCITY_USERNAME,
      password: process.env.VELOCITY_PASSWORD,
    },
    { headers: { "Content-Type": "application/json" } }
  );

  cachedToken = response.data.token;
  tokenExpiresAt = response.data.expires_at;

  console.log("Velocity token refreshed, expires at:", tokenExpiresAt);
  return cachedToken;
};

// Axios instance that auto-injects the auth token
const velocityClient = async (method, endpoint, data = {}) => {
  const token = await getVelocityToken();
  return axios({
    method,
    url: `${VELOCITY_BASE_URL}${endpoint}`,
    data,
    headers: {
      "Content-Type": "application/json",
      Authorization: token,
    },
  });
};


// ─── 1. Create Warehouse ──────────────────────────────────────────────────────
export const createVelocityWarehouse = async (warehouseData) => {
  try {
    console.log("Creating Velocity warehouse:", warehouseData.name);

    const payload = {
      name: warehouseData.name,
      phone_number: warehouseData.phone_number,
      gst_no: warehouseData.gst_no || "",
      email: warehouseData.email,
      contact_person: warehouseData.contact_person,
      address_attributes: {
        street_address: warehouseData.address_attributes.street_address,
        zip: warehouseData.address_attributes.zip,
        city: warehouseData.address_attributes.city,
        state: warehouseData.address_attributes.state,
        country: warehouseData.address_attributes.country,
      },
    };

    console.log("VELOCITY WAREHOUSE PAYLOAD:", JSON.stringify(payload, null, 2));

    const response = await velocityClient("POST", "/custom/api/v1/warehouse", payload);

    console.log("VELOCITY WAREHOUSE RESPONSE:", response.data);

    return {
      success: true,
      message: "Velocity warehouse created successfully",
      warehouse_id: response.data.payload.warehouse_id,
      data: response.data,
    };
  } catch (error) {
    console.error("Error creating Velocity warehouse:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 2. Serviceability Check ──────────────────────────────────────────────────
export const checkVelocityServiceability = async ({ from, to, payment_mode, shipment_type }) => {
  try {
    console.log(`Checking serviceability: ${from} → ${to} [${payment_mode} / ${shipment_type}]`);

    const response = await velocityClient("POST", "/custom/api/v1/serviceability", {
      from,
      to,
      payment_mode,
      shipment_type,
    });

    return response.data;
  } catch (error) {
    console.error("Error checking Velocity serviceability:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 3. Create Forward Shipment (Order + Courier in one step) ─────────────────
export const createVelocityForwardShipment = async (orderData) => {
  try {
    console.log("Creating Velocity forward shipment for order:", orderData.order_id);

    const payload = {
      order_id: orderData.order_id,
      order_date: orderData.order_date,
      carrier_id: orderData.carrier_id || "",

      billing_customer_name: orderData.billing_customer_name,
      billing_last_name: orderData.billing_last_name || "",
      billing_address: orderData.billing_address,
      billing_city: orderData.billing_city,
      billing_pincode: orderData.billing_pincode,
      billing_state: orderData.billing_state,
      billing_country: orderData.billing_country,
      billing_email: orderData.billing_email || "",
      billing_phone: orderData.billing_phone,

      shipping_is_billing: orderData.shipping_is_billing ?? true,
      print_label: orderData.print_label ?? true,

      order_items: orderData.order_items.map((item) => ({
        name: item.name,
        sku: item.sku,
        units: item.units,
        selling_price: item.selling_price,
        discount: item.discount || 0,
        tax: item.tax || 0,
      })),

      payment_method: orderData.payment_method, // "COD" or "PREPAID"
      sub_total: orderData.sub_total,
      cod_collectible: orderData.payment_method === "COD" ? orderData.cod_collectible : 0,

      length: orderData.length,
      breadth: orderData.breadth,
      height: orderData.height,
      weight: orderData.weight,

      pickup_location: orderData.pickup_location,
      warehouse_id: orderData.warehouse_id,
      rto_warehouse_id: orderData.rto_warehouse_id || "",

      ...(orderData.vendor_details && { vendor_details: orderData.vendor_details }),
    };

    console.log("VELOCITY FORWARD SHIPMENT PAYLOAD:", JSON.stringify(payload, null, 2));

    const response = await velocityClient(
      "POST",
      "/custom/api/v1/forward-order-orchestration",
      payload
    );

    console.log("VELOCITY FORWARD SHIPMENT RESPONSE:", response.data);
    return response.data;
  } catch (error) {
    console.error("Error creating Velocity forward shipment:", JSON.stringify(error.response?.data, null, 2) || error.message);
    // Attach parsed response data for upstream handlers
    if (error.response?.data) {
      error.velocityError = error.response.data;
    }
    throw error;
  }
};


// ─── 4a. Create Forward Order Only (No Courier) ───────────────────────────────
export const createVelocityForwardOrder = async (orderData) => {
  try {
    console.log("Creating Velocity forward order (no courier):", orderData.order_id);

    const payload = {
      order_id: orderData.order_id,
      order_date: orderData.order_date,
      channel_id: orderData.channel_id || "",

      billing_customer_name: orderData.billing_customer_name,
      billing_last_name: orderData.billing_last_name || "",
      billing_address: orderData.billing_address,
      billing_city: orderData.billing_city,
      billing_pincode: orderData.billing_pincode,
      billing_state: orderData.billing_state,
      billing_country: orderData.billing_country,
      billing_email: orderData.billing_email || "",
      billing_phone: orderData.billing_phone,

      shipping_is_billing: orderData.shipping_is_billing ?? true,
      print_label: orderData.print_label ?? true,

      order_items: orderData.order_items,
      payment_method: orderData.payment_method,
      sub_total: orderData.sub_total,
      cod_collectible: orderData.payment_method === "COD" ? orderData.cod_collectible : 0,

      length: orderData.length,
      breadth: orderData.breadth,
      height: orderData.height,
      weight: orderData.weight,

      pickup_location: orderData.pickup_location,
      warehouse_id: orderData.warehouse_id,
      rto_warehouse_id: orderData.rto_warehouse_id || "",

      ...(orderData.vendor_details && { vendor_details: orderData.vendor_details }),
    };

    const response = await velocityClient("POST", "/custom/api/v1/forward-order", payload);
    console.log("VELOCITY FORWARD ORDER RESPONSE:", response.data);
    return response.data;
  } catch (error) {
    console.error("Error creating Velocity forward order:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 4b. Assign Courier to Existing Forward Order ─────────────────────────────
export const assignVelocityForwardCourier = async (shipment_id, carrier_id = "") => {
  try {
    console.log("Assigning courier to Velocity shipment:", shipment_id);

    const response = await velocityClient("POST", "/custom/api/v1/forward-order-shipment", {
      shipment_id,
      carrier_id,
    });

    console.log("VELOCITY ASSIGN COURIER RESPONSE:", response.data);
    return response.data;
  } catch (error) {
    console.error("Error assigning Velocity courier:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 5. Create Reverse Shipment (Order + Courier in one step) ─────────────────
export const createVelocityReverseShipment = async (returnData) => {
  try {
    console.log("Creating Velocity reverse shipment for order:", returnData.order_id);

    const response = await velocityClient(
      "POST",
      "/custom/api/v1/reverse-order-orchestration",
      returnData
    );

    console.log("VELOCITY REVERSE SHIPMENT RESPONSE:", response);
    return response.data;
  } catch (error) {
    console.error("Error creating Velocity reverse shipment:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 5a. Create Reverse Order Only ────────────────────────────────────────────
export const createVelocityReverseOrder = async (returnData) => {
  try {
    console.log("Creating Velocity reverse order (no courier):", returnData.order_id);

    const response = await velocityClient("POST", "/custom/api/v1/reverse-order", returnData);
    console.log("VELOCITY REVERSE ORDER RESPONSE:", response.data);
    return response.data;
  } catch (error) {
    console.error("Error creating Velocity reverse order:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 5b. Assign Courier to Existing Reverse Order ────────────────────────────
export const assignVelocityReverseCourier = async (return_id, warehouse_id, carrier_id = "") => {
  try {
    console.log("Assigning courier to Velocity return:", return_id);

    const response = await velocityClient("POST", "/custom/api/v1/reverse-order-shipment", {
      return_id,
      warehouse_id,
      carrier_id,
    });

    console.log("VELOCITY REVERSE COURIER RESPONSE:", response.data);
    return response.data;
  } catch (error) {
    console.error("Error assigning Velocity reverse courier:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 6. Cancel Order ──────────────────────────────────────────────────────────
export const cancelVelocityOrder = async (awbs) => {
  try {
    console.log("Cancelling Velocity AWBs:", awbs);

    const response = await velocityClient("POST", "/custom/api/v1/cancel-order", { awbs });
    console.log("VELOCITY CANCEL RESPONSE:", response.data);
    return response.data;
  } catch (error) {
    console.error("Error cancelling Velocity order:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 7. Order Tracking ────────────────────────────────────────────────────────
export const trackVelocityOrders = async (awbs) => {
  try {
    console.log("Tracking Velocity AWBs:", awbs);

    const response = await velocityClient("POST", "/custom/api/v1/order-tracking", { awbs });
    return response.data;
  } catch (error) {
    console.error("Error tracking Velocity orders:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 8. Summary Report ────────────────────────────────────────────────────────
export const getVelocitySummaryReport = async (start_date_time, end_date_time, shipment_type) => {
  try {
    console.log(`Fetching Velocity report: ${shipment_type} | ${start_date_time} → ${end_date_time}`);

    const response = await velocityClient("POST", "/custom/api/v1/reports", {
      start_date_time,
      end_date_time,
      shipment_type,
    });

    return response.data;
  } catch (error) {
    console.error("Error fetching Velocity report:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 9. Get Rates ─────────────────────────────────────────────────────────────
export const getVelocityRates = async (rateData) => {
  try {
    console.log("Fetching Velocity rates:", rateData);

    const response = await velocityClient("POST", "/custom/api/v1/rates", rateData);
    return response.data;
  } catch (error) {
    console.error("Error fetching Velocity rates:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 10. Get Forward Shipments ────────────────────────────────────────────────
export const getVelocityShipments = async (filters = {}) => {
  try {
    const payload = { page: 1, per_page: 20, ...filters };
    const response = await velocityClient("POST", "/custom/api/v1/shipments", payload);
    return response.data;
  } catch (error) {
    console.error("Error fetching Velocity shipments:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 11. Get Return Orders ────────────────────────────────────────────────────
export const getVelocityReturns = async (filters = {}) => {
  try {
    const payload = { page: 1, per_page: 20, ...filters };
    const response = await velocityClient("POST", "/custom/api/v1/returns", payload);
    return response.data;
  } catch (error) {
    console.error("Error fetching Velocity returns:", error.response?.data || error.message);
    throw error;
  }
};


// ─── 12. NDR Actions ──────────────────────────────────────────────────────────
export const initiateVelocityReattempt = async (awb, options = {}) => {
  try {
    console.log("Initiating Velocity reattempt for AWB:", awb);

    const response = await velocityClient("POST", "/custom/api/v1/reattempt", {
      awb,
      ...(options.updated_address && { updated_address: options.updated_address }),
      ...(options.updated_phone_number && { updated_phone_number: options.updated_phone_number }),
      ...(options.comments && { comments: options.comments }),
    });

    return response.data;
  } catch (error) {
    console.error("Error initiating Velocity reattempt:", error.response?.data || error.message);
    throw error;
  }
};

export const initiateVelocityRTO = async (awb) => {
  try {
    console.log("Initiating Velocity RTO for AWB:", awb);

    const response = await velocityClient("POST", "/custom/api/v1/initiate-rto", { awb });
    return response.data;
  } catch (error) {
    console.error("Error initiating Velocity RTO:", error.response?.data || error.message);
    throw error;
  }
};