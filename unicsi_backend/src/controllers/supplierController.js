import {
  signup,
  login,
  profile,
  signup_send_otp,
  add_bank_details,
  add_gst_details,
  getAllSupplier,
  add_products,
  add_product_variants,
  add_product_images,
  create_warehouse,
  update_warehouse,
  get_warehouse,
  delete_warehouse,
  create_inventory,
  update_inventory_stock,
  get_inventory,
  delete_inventory,
  get_inventory_by_filter,
  logout,
  updatePersonalDetails,
  get_bank_account_details,
  update_bank_details,
  get_gst_details,
  get_products,
  get_single_product,
  update_product,
  get_bulk_price_refresh_reminders,
  get_submitted_source_requests,
  get_supplier_bulk_orders,
  bilti_upload,
  get_all_orders_for_supplier,
  toggle_warehouse_status,
  update_order_status,
  update_bulk_order_status,
  get_supplier_kyc_status,
  submit_supplier_kyc,
  change_supplier_password,
  create_support_ticket,
  get_support_tickets,
  get_support_ticket_by_id,
} from "../utils/supplierFnc.js";
import { getAdminBankDetailsForSupplier } from "../utils/adminFunc.js";
import { getPlatformCollectionAccount } from "../utils/platformCollectionAccount.js";
import { createVelocityForwardShipment, createVelocityForwardOrder, assignVelocityForwardCourier, createVelocityWarehouse } from "../services/velocityLogistics.js";
import { generateShippingLabelPDF } from "../services/labelGenerator.js";
import { Op } from "sequelize";
import {
  BulkOrderUpload,
  ShopifyOrder,
  ShopifyOrderItem,
  Supplier,
} from "../models/index.js";
import axios from "axios";

class SupplierController {
  async supplier_register(req, res) {
    try {
      console.log(req.body);
      const result = await signup(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async supplier_send_otp(req, res) {
    try {
      const result = await signup_send_otp(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async supplier_verify_otp(req, res) {
    try {
      const result = await signup(req.body);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async supplier_login(req, res) {
    try {
      const result = await login(req, res);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async supplier_logout(req, res) {
    try {
      const result = await logout(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async supplier_profile(req, res) {
    try {
      const result = await profile(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async supplier_change_password(req, res) {
    try {
      const result = await change_supplier_password(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }

  async create_support_ticket(req, res) {
    try {
      const result = await create_support_ticket(req);
      if (!result.success) {
        return res.status(result.statusCode || 400).json(result);
      }
      return res.status(201).json(result);
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }

  async get_support_tickets(req, res) {
    try {
      const result = await get_support_tickets(req);
      if (!result.success) {
        return res.status(result.statusCode || 400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }

  async get_support_ticket_by_id(req, res) {
    try {
      const result = await get_support_ticket_by_id(req);
      if (!result.success) {
        const status =
          result.statusCode ||
          (result.error === "Support ticket not found." ? 404 : 400);
        return res.status(status).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }

  async supplier_kyc_status(req, res) {
    try {
      const result = await get_supplier_kyc_status(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }

  async supplier_submit_kyc(req, res) {
    try {
      const result = await submit_supplier_kyc(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }

  // async supplier_update_profile(req, res) {
  //     try {
  //         const result = await profile(req);
  //         res.json(result);
  //     } catch (error) {
  //         res.status(500).json({ error: error.message });
  //     }
  // }

  // async supplier_update_password(req, res) {
  //     try {
  //         const result = await profile(req);
  //         res.json(result);
  //     } catch (error) {
  //         res.status(500).json({ error: error.message });
  //     }
  // }

  // async supplier_update_profile(req, res) {
  //     try {
  //         const result = await profile(req);
  //         res.json(result);
  //     } catch (error) {
  //         res.status(500).json({ error: error.message });
  //     }

  // }

  // async supplier_update_password(req, res) {

  // }

  async supplier_bank_account_details(req, res) {
    try {
      const result = await add_bank_details(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async update_bank_account_details(req, res) {
    try {
      const result = await update_bank_details(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_bank_account_details(req, res) {
    try {
      const result = await get_bank_account_details(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async add_gst_details(req, res) {
    try {
      const result = await add_gst_details(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_gst_details(req, res) {
    try {
      const result = await get_gst_details(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async getAllSupplier(req, res) {
    try {
      const result = await getAllSupplier();
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async add_products(req, res) {
    try {
      const result = await add_products(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(201).json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_products(req, res) {
    try {
      const result = await get_products(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_bulk_price_refresh_reminders(req, res) {
    try {
      const result = await get_bulk_price_refresh_reminders(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_submitted_source_requests(req, res) {
    try {
      const result = await get_submitted_source_requests(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_supplier_bulk_orders(req, res) {
    try {
      const result = await get_supplier_bulk_orders(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_single_product(req, res) {
    try {
      const result = await get_single_product(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async update_product(req, res) {
    try {
      const result = await update_product(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async delete_product(req, res) {
    try {
      const result = await delete_product(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async add_product_variants(req, res) {
    try {
      const result = await add_product_variants(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async add_product_images(req, res) {
    try {
      const result = await add_product_images(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async create_warehouse(req, res) {
    try {
      const result = await create_warehouse(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async update_warehouse(req, res) {
    try {
      const result = await update_warehouse(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_warehouse(req, res) {
    try {
      const result = await get_warehouse(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async delete_warehouse(req, res) {
    try {
      const result = await delete_warehouse(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async toggle_warehouse_status(req, res) {
    try {
      const result = await toggle_warehouse_status(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async create_inventory(req, res) {
    try {
      const result = await create_inventory(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_inventory(req, res) {
    try {
      const result = await get_inventory(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async update_inventory_stock(req, res) {
    try {
      const result = await update_inventory_stock(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async delete_inventory(req, res) {
    try {
      const result = await delete_inventory(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_inventory_by_filter(req, res) {
    try {
      const result = await get_inventory_by_filter(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async supplier_personal_details(req, res) {
    try {
      const result = await updatePersonalDetails(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  /** Where to pay Unicsi (UPI / bank) for manual top-ups — same data superadmin configures. */
  async get_platform_payment_details(req, res) {
    try {
      const result = await getPlatformCollectionAccount();
      if (!result.success) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  async get_admin_bank_details(req, res) {
    try {
      const result = await getAdminBankDetailsForSupplier();
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async bilti_upload(req, res) {
    try {
      const result = await bilti_upload(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async get_all_orders_for_supplier(req, res) {
    try {
      const result = await get_all_orders_for_supplier(req);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async update_order_status(req, res) {
    try {
      const result = await update_order_status(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async create_shipment(req, res) {
    try {
      const { carrier_id, ...shipmentData } = req.body;

      if (carrier_id) {
        // Manual courier selection: 2-step flow (create order → assign courier)
        const orderResult = await createVelocityForwardOrder(shipmentData);

        if (!orderResult?.payload?.shipment_id) {
          return res.status(400).json({
            success: false,
            message: "Failed to create order",
            data: orderResult?.payload || orderResult,
          });
        }

        const shipment_id = orderResult.payload.shipment_id;
        const assignResult = await assignVelocityForwardCourier(shipment_id, carrier_id);

        return res.json({
          success: true,
          message: "Shipment created with selected courier",
          data: {
            shipment_id,
            carrier_id,
            awb: assignResult?.payload?.awb || assignResult?.payload?.tracking_number || null,
            order: orderResult.payload,
            assignment: assignResult.payload,
          },
        });
      }

      // Auto-assign courier (original flow)
      const result = await createVelocityForwardShipment(shipmentData);
      if (result.status !== 1) {
        return res.status(400).json({
          success: false,
          message: "Shipment creation failed",
          data: result,
        });
      }
      res.json({
        success: true,
        message: "Shipment created successfully",
        data: result.payload,
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.response?.data?.message || error.message,
      });
    }
  }

  async generate_shipping_label(req, res) {
    try {
      const { shipmentId } = req.body;
      if (!shipmentId) {
        return res
          .status(400)
          .json({ success: false, message: "shipmentId (AWB) is required" });
      }

      let order = await ShopifyOrder.findOne({
        where: {
          [Op.or]: [{ tracking_number: shipmentId }, { awb_code: shipmentId }],
        },
      });

      let supplier;
      let isBulkOrder = false;

      if (!order) {
        // Fallback: check BulkOrderUpload table (manual/CSV orders)
        const bulkOrder = await BulkOrderUpload.findOne({
          where: {
            [Op.or]: [{ tracking_number: shipmentId }, { awb_code: shipmentId }],
          },
        });

        if (!bulkOrder) {
          return res
            .status(404)
            .json({ success: false, message: "No order found for this AWB" });
        }

        isBulkOrder = true;
        supplier = await Supplier.findByPk(bulkOrder.supplier_id, {
          attributes: ["supplier_id", "name", "email", "number"],
        });

        // Adapt BulkOrderUpload to the shape expected by generateShippingLabelPDF
        order = {
          order_id: bulkOrder.order_id,
          awb_code: bulkOrder.awb_code,
          tracking_number: bulkOrder.tracking_number,
          tracking_carrier: bulkOrder.tracking_carrier,
          payment_method: bulkOrder.payment_method,
          total_price: bulkOrder.product_price,
          applied_weight: bulkOrder.package_weight_kg,
          createdAt: bulkOrder.created_at || bulkOrder.createdAt,
          shopify_order_name: bulkOrder.external_order_id,
          shipping_address: {
            first_name: bulkOrder.customer_name,
            address1: bulkOrder.address_line_1,
            address2: bulkOrder.address_line_2,
            city: bulkOrder.customer_city,
            province: bulkOrder.customer_state,
            country: "India",
            zip: bulkOrder.customer_pincode,
            phone: bulkOrder.customer_mobile_no,
          },
          items: [
            {
              title: bulkOrder.product_name,
              sku: bulkOrder.product_sku_id,
              quantity: bulkOrder.product_quantity,
              price: bulkOrder.product_price,
            },
          ],
        };
      } else {
        const [sup, orderItems] = await Promise.all([
          Supplier.findByPk(order.supplier_id, {
            attributes: ["supplier_id", "name", "email", "number"],
          }),
          ShopifyOrderItem.findAll({ where: { order_id: order.order_id } }),
        ]);
        supplier = sup;

        // Attach items for the label generator — fall back to items_json if no DB records
        order.items = orderItems.length
          ? orderItems.map((i) => i.toJSON())
          : order.items_json
            ? typeof order.items_json === "string"
              ? JSON.parse(order.items_json)
              : order.items_json
            : [];
      }

      const pdfBuffer = await generateShippingLabelPDF(order, supplier);

      res.set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="label-${shipmentId}.pdf"`,
        "Content-Length": pdfBuffer.length,
      });
      res.send(pdfBuffer);
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async generate_bulk_order_shipping_label(req, res) {
    try {
      const { shipmentId } = req.body;
      if (!shipmentId) {
        return res
          .status(400)
          .json({ success: false, message: "shipmentId (AWB) is required" });
      }

      const order = await BulkOrderUpload.findOne({
        where: {
          [Op.or]: [{ tracking_number: shipmentId }, { awb_code: shipmentId }],
        },
      });

      if (!order) {
        return res
          .status(404)
          .json({
            success: false,
            message: "No bulk order found for this AWB",
          });
      }

      const supplier = await Supplier.findByPk(order.supplier_id, {
        attributes: ["supplier_id", "name", "email", "number"],
      });

      // Adapt BulkOrderUpload to the shape expected by generateShippingLabelPDF
      const adapted = {
        order_id: order.order_id,
        awb_code: order.awb_code,
        tracking_number: order.tracking_number,
        tracking_carrier: order.tracking_carrier,
        payment_method: order.payment_method,
        total_price: order.product_price,
        applied_weight: order.package_weight_kg,
        createdAt: order.created_at || order.createdAt,
        shopify_order_name: order.external_order_id,
        shipping_address: {
          first_name: order.customer_name,
          address1: order.address_line_1,
          address2: order.address_line_2,
          city: order.customer_city,
          province: order.customer_state,
          country: "India",
          zip: order.customer_pincode,
          phone: order.customer_mobile_no,
        },
        items: [
          {
            name: order.product_name,
            sku: order.product_sku_id,
            quantity: order.product_quantity,
            price: order.product_price,
            tax_rate: order.product_tax_rate,
            hsn_code: order.product_hsn_code,
            discount: order.product_discount,
          },
        ],
      };

      const pdfBuffer = await generateShippingLabelPDF(adapted, supplier);

      res.set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="label-${shipmentId}.pdf"`,
        "Content-Length": pdfBuffer.length,
      });

      res.send(pdfBuffer);
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  }

  async add_logistic_details_to_warehouse(req, res) {
    try {
      const result = await createVelocityWarehouse(req.body);
      res.json(result);
    } catch (error) {
      res.status(500).json({
        success: false,
        message: error.response?.data?.message || error.message,
      });
    }
  }

  async get_state_by_country(req, res) {
    const { country_id } = req.body;

    console.log("Fetching states for country_id:", country_id);
    try {
      const response = await axios.post(
        "https://pre-alpha.ithinklogistics.com/api_v3/state/get.json",
        {
          data: {
            country_id: 101,
            access_token: process.env.ITHINK_LOGISTICS_API_KEY,
            secret_key: process.env.ITHINK_LOGISTICS_API_SECRET,
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
        },
      );

      res.json(response.data);
    } catch (error) {
      console.error(
        "Error fetching states:",
        error.response?.data || error.message,
      );
      res.status(500).json({ error: error.message });
    }
  }

  async get_city_by_state(req, res) {
    const { state_id } = req.body;
    try {
      const response = await axios.post(
        "https://pre-alpha.ithinklogistics.com/api_v3/city/get.json",
        {
          data: {
            state_id: state_id,
            access_token: process.env.ITHINK_LOGISTICS_API_KEY,
            secret_key: process.env.ITHINK_LOGISTICS_API_SECRET,
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
        },
      );

      res.json(response.data);
    } catch (error) {
      console.error(
        "Error fetching cities:",
        error.response?.data || error.message,
      );
      res.status(500).json({ error: error.message });
    }
  }

  // ─── NDR Cases for Supplier ─────────────────────────────────────────────────
  async get_ndr_cases(req, res) {
    try {
      const { supplierId, role } = req.user;
      if (role !== "SUPPLIER")
        return res
          .status(403)
          .json({ success: false, message: "Unauthorized" });

      const { NdrCase, ShopifyOrderItem, ShopifyOrder } =
        await import("../models/index.js");
      const { status, page = 1, limit = 50 } = req.query;
      const where = {};
      if (status) where.status = status;

      const offset = (page - 1) * limit;
      const { rows, count } = await NdrCase.findAndCountAll({
        where,
        include: [
          {
            model: ShopifyOrderItem,
            as: "order_item",
            required: true,
            include: [
              {
                model: ShopifyOrder,
                as: "shopify_order",
                required: true,
                where: { supplier_id: supplierId },
              },
            ],
          },
        ],
        order: [["createdAt", "DESC"]],
        limit: Number(limit),
        offset,
      });

      return res.json({
        success: true,
        data: rows,
        pagination: { total: count, page: Number(page), limit: Number(limit) },
      });
    } catch (error) {
      console.error("Error fetching supplier NDR cases:", error.message);
      return res.status(500).json({ success: false, message: error.message });
    }
  }

  async getBulkOrderUploads(req, res) {
    try {
      const { page = 1, limit = 20 } = req.query;
      const { supplier_id } = req.params;

      if (!supplier_id) {
        return res.status(400).json({
          success: false,
          error: "supplier_id is required",
        });
      }

      const safePage = Math.max(Number(page) || 1, 1);
      const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
      const offset = (safePage - 1) * safeLimit;

      const { count, rows } = await BulkOrderUpload.findAndCountAll({
        where: { supplier_id },
        order: [["order_id", "DESC"]],
        limit: safeLimit,
        offset,
      });

      return res.status(200).json({
        success: true,
        data: {
          total: count,
          page: safePage,
          limit: safeLimit,
          totalPages: Math.ceil(count / safeLimit),
          records: rows,
        },
      });
    } catch (error) {
      console.error("Error fetching bulk order uploads:", error);
      return res.status(500).json({
        success: false,
        error: "Failed to fetch bulk order uploads",
      });
    }
  }

  async update_bulk_order_status(req, res) {
    try {
      const result = await update_bulk_order_status(req);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
}

export default new SupplierController();
