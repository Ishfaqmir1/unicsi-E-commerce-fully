import axios from "axios";


const formatDate = (date) => {
    const d = new Date(date);
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
};


const buildIThinkPayload = (order) => {
    console.log("Building payload for order:", order.shopify_order_name);

    const productTotal = order.items_json.reduce((sum, item) => {
        return sum + (Number(item.price) * Number(item.quantity));
    }, 0);

    return {
        data: {
            shipments: [
                {
                    waybill: "",

                    order: order.shopify_order_name.replace("#", ""),
                    sub_order: "A",

                    order_date: formatDate(order.createdAt),
                    total_amount: productTotal.toFixed(2),

                    name: order.shipping_address.name,
                    company_name: "",

                    add: order.shipping_address.address1,
                    add2: order.shipping_address.address2 || "",
                    add3: "",

                    pin: order.shipping_address.zip,
                    city: order.shipping_address.city,
                    state: order.shipping_address.province,
                    country: order.shipping_address.country,

                    phone: order.shipping_address.phone || "9999999999",
                    alt_phone: "",

                    email: order.customer_email,

                    // ✅ Billing
                    is_billing_same_as_shipping: "yes",

                    billing_name: order.billing_address.name,
                    billing_company_name: "",
                    billing_add: order.billing_address.address1,
                    billing_add2: order.billing_address.address2 || "",
                    billing_add3: "",
                    billing_pin: order.billing_address.zip,
                    billing_city: order.billing_address.city,
                    billing_state: order.billing_address.province,
                    billing_country: order.billing_address.country,
                    billing_phone: order.billing_address.phone || "9999999999",
                    billing_alt_phone: "",
                    billing_email: order.customer_email,

                    // ✅ Products (FIXED)
                    products: order.items_json.map(item => ({
                        product_name: item.title,
                        product_sku: item.sku,
                        product_quantity: String(item.quantity),
                        product_price: item.price,
                        product_tax_rate: "5",
                        product_hsn_code: "",
                        product_discount: "0",
                        product_img_url: "" // optional
                    })),

                    // ✅ Shipment Dimensions
                    shipment_length: "10",
                    shipment_width: "10",
                    shipment_height: "5",
                    weight: "0.5", // ⚠️ must be in KG (400g = 0.4)

                    // ✅ Charges
                    shipping_charges: "0",
                    giftwrap_charges: "0",
                    transaction_charges: "0",
                    total_discount: "0",
                    first_attemp_discount: "0",

                    cod_charges: "0",
                    advance_amount: "0",

                    cod_amount: productTotal.toFixed(2), // ⚠️ COD amount must be sent if payment_mode is COD, else send 0

                    // ⚠️ IMPORTANT
                    payment_mode: order.total_price > 0 ? "COD" : "Prepaid",

                    reseller_name: "",
                    eway_bill_number: "",
                    gst_number: "",
                    what3words: "",

                    return_address_id: "3731",

                    // ✅ NEW REQUIRED FIELDS (YOU MISSED THESE)
                    api_source: "1",
                    store_id: "1"
                }
            ],

            pickup_address_id: "3731",

            access_token: process.env.ITHINK_LOGISTICS_API_KEY,
            secret_key: process.env.ITHINK_LOGISTICS_API_SECRET,

            logistics: "Delhivery",
            s_type: "",
            order_type: ""
        }
    };
};


export const createShipment = async (shipmentData) => {
    try {

        const payload = buildIThinkPayload(shipmentData);

        const response = await axios.post("https://pre-alpha.ithinklogistics.com/api_v3/order/add.json", payload, {
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
        });
        return response.data;
    } catch (error) {
        console.error("Error creating shipment:", error.response ? error.response.data : error.message);
        throw error;
    }
};


export const generateLabel = async (shipmentId) => {
  try {
    console.log("Generating label for shipment ID:", shipmentId);

    const payload = {
      data: {
        awb_numbers: String(shipmentId), // must be string
        page_size: "A4",
        access_token: process.env.ITHINK_LOGISTICS_API_KEY,
        secret_key: process.env.ITHINK_LOGISTICS_API_SECRET,
        display_cod_prepaid: "",
        display_shipper_mobile: "",
        display_shipper_address: ""
      }
    };

    console.log("LABEL PAYLOAD:", JSON.stringify(payload, null, 2));

    const response = await axios.post(
      "https://pre-alpha.ithinklogistics.com/api_v3/shipping/label.json",
      payload,
      {
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        }
      }
    );

    return response.data;

  } catch (error) {
    console.error(
      "Error fetching shipment labels:",
      error.response?.data || error.message
    );
    throw error;
  }
};


export const generatePickUpAddress = async (warehouseData) => {
  try {
    console.log("Adding warehouse:", warehouseData);

    const payload = {
      data: {
        company_name: warehouseData.company_name,
        address1: warehouseData.address1,
        address2: warehouseData.address2 || "",
        mobile: warehouseData.mobile,
        pincode: warehouseData.pincode,
        city_id: String(warehouseData.city_id),
        state_id: String(warehouseData.state_id),
        country_id: "101",

        access_token: process.env.ITHINK_LOGISTICS_API_KEY,
        secret_key: process.env.ITHINK_LOGISTICS_API_SECRET
      }
    };

    console.log("FINAL PAYLOAD:", JSON.stringify(payload, null, 2));

    const response = await axios.post(
      "https://pre-alpha.ithinklogistics.com/api_v3/warehouse/add.json",
      payload,
      {
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        }
      }
    );

    console.log("WAREHOUSE RESPONSE:", response.data);

    return {
      success: true,
      message: "Warehouse created successfully",
      data: response.data
    };

  } catch (error) {
    console.error(
      "Error adding warehouse:",
      error.response?.data || error.message
    );
    throw error;
  }
};