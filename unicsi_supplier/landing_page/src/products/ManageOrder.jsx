import { useState, useEffect, useRef } from "react";
import Pagination from "../ui/Pagination";
import BulkOrderTable from "./Bulkordertable";
import {
  getBulkOrders,
  uploadBiltiDetails,
  fetchAllAddresses,
  createShipment,
  generateLabel,
  updateOrderStatus,
  trackShipment,
  getManualOrders,
  updateManualOrderStatus,
  createBulkOrderShipment,
  generateBulkOrderLabel
} from "../services/prodile/profile.service";
import { shopifyOrders } from "../services/prodile/profile.service";

const ORDER_HEADERS = [
  "Product",
  "SKU",
  "Stock",
  "Status",
  "SLA",
  "AWB",
  "Courier",
  "Actions",
];

const MANUAL_ORDER_HEADERS = [
  "Order ID",
  "External Order ID",
  "Product",
  "SKU",
  "Qty",
  "Price",
  "Tax Rate",
  "Payment",
  "Customer",
  "Mobile",
  "City / State",
  "Pincode",
  "Warehouse",
  "Package ID",
  "Weight (kg)",
  "Status",
  "AWB",
  "Courier",
  "Created At",
  "Actions",
];

const MANUAL_STATUS_MAP = {
  All: [],
  Pending: ["Pending"],
  Dispatched: ["Dispatched"],
  "In Transit": ["In_Transit"],
  Delivered: ["Delivered"],
  Cancelled: ["Cancelled"],
  Refunded: ["Refunded"],
  Hold: ["Hold"],
};

const SLA_STATUS_OPTIONS = [
  { value: "", label: "-- Select Option --" },
  { value: "breached", label: "Breached" },
  { value: "at_risk", label: "At Risk" },
  { value: "on_track", label: "On Track" },
];

// ── helpers ───────────────────────────────────────────────────────────────────
function formatOrderDate(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function normalizeBillingPhone(phone, fallback = "9999999999") {
  const digits = String(phone || "").replace(/\D/g, "");

  if (!digits) return fallback;
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }

  return digits;
}

/**
 * Validates the shipment payload before sending to the API.
 * Returns an array of missing/invalid field names, or [] if valid.
 */
function validateShipmentPayload(payload) {
  const required = [
    { key: "order_id", label: "Order ID" },
    { key: "order_date", label: "Order Date" },
    { key: "billing_customer_name", label: "Customer Name" },
    { key: "billing_address", label: "Billing Address" },
    { key: "billing_city", label: "Billing City" },
    { key: "billing_pincode", label: "Billing Pincode" },
    { key: "billing_state", label: "Billing State" },
    { key: "billing_country", label: "Billing Country" },
    { key: "billing_phone", label: "Billing Phone" },
    { key: "payment_method", label: "Payment Method" },
    { key: "sub_total", label: "Sub Total" },
    { key: "length", label: "Length" },
    { key: "breadth", label: "Breadth" },
    { key: "height", label: "Height" },
    { key: "weight", label: "Weight" },
    { key: "pickup_location", label: "Pickup Location" },
    {
      key: "warehouse_id",
      label: "Warehouse ID (address not registered with courier)",
    },
  ];

  const missing = [];
  for (const { key, label } of required) {
    const val = payload[key];
    if (val === undefined || val === null || val === "") {
      missing.push(label);
    }
  }

  if (!payload.order_items || payload.order_items.length === 0) {
    missing.push("Order Items");
  }

  return missing;
}

// Build payload for Shopify orders
function buildShipmentPayload(row, activeWarehouse, rtoSameAddress) {
  const sa = row.shippingAddress ?? {};
  const ba = row.billingAddress ?? {};
  const billingPhone = normalizeBillingPhone(
    ba.phone || sa.phone || row.customerPhone,
  );

  return {
    order_id: row.orderId,
    order_date: formatOrderDate(row.createdAt),
    carrier_id: "",
    billing_customer_name: ba.first_name ?? sa.first_name ?? row.customerFirstName ?? "",
    billing_last_name: ba.last_name ?? sa.last_name ?? row.customerLastName ?? "",
    billing_address: ba.address1 ?? sa.address1 ?? "",
    billing_city: ba.city ?? sa.city ?? "",
    billing_pincode: ba.zip ?? sa.zip ?? "",
    billing_state: ba.province ?? sa.province ?? "",
    billing_country: ba.country ?? sa.country ?? "",
    billing_email: row.customerEmail ?? "",
    billing_phone: billingPhone,
    shipping_is_billing: true,
    print_label: true,
    order_items: [
      {
        name: row.product,
        sku: row.sku,
        units: row.stock,
        selling_price: parseFloat(row.price) || 0,
        discount: 0,
        tax: 0,
      },
    ],
    payment_method: row.paymentMethod === "COD" ? "COD" : "PREPAID",
    sub_total: parseFloat(row.totalPrice) || 0,
    cod_collectible:
      row.paymentMethod === "COD" ? parseFloat(row.totalPrice) || 0 : 0,
    length: 10,
    breadth: 10,
    height: 10,
    weight: 1,
    pickup_location: activeWarehouse?.warehouse_code || "Primary",
    warehouse_id: activeWarehouse?.velocity_warehouse_id || activeWarehouse?.warehouse_code || "",
    rto_warehouse_id: rtoSameAddress
      ? ""
      : (activeWarehouse?.velocity_warehouse_id || activeWarehouse?.warehouse_code || ""),
    vendor_details: {
      email: row.customerEmail ?? "",
      phone: ba.phone || sa.phone || row.customerPhone || "9999999999",
      name: `${ba.first_name ?? sa.first_name ?? row.customerFirstName ?? ""} ${ba.last_name ?? sa.last_name ?? row.customerLastName ?? ""}`.trim(),
      address: ba.address1 ?? sa.address1 ?? "",
      address_2: ba.address2 ?? sa.address2 ?? "",
      city: ba.city ?? sa.city ?? "",
      state: ba.province ?? sa.province ?? "",
      country: ba.country ?? sa.country ?? "",
      pin_code: ba.zip ?? sa.zip ?? "",
      pickup_location: activeWarehouse?.warehouse_code || "Primary",
    },
  };
}

// Build payload for Manual orders
function buildManualShipmentPayload(rec, activeWarehouse, rtoSameAddress) {
  return {
    order_id: rec.order_id,
    order_date: formatOrderDate(rec.created_at || rec.createdAt),
    carrier_id: "",
    billing_customer_name: rec.customer_name ?? "",
    billing_last_name: "",
    billing_address: rec.address_line_1 ?? "",
    billing_address_2: rec.address_line_2 ?? "",
    billing_city: rec.customer_city ?? "",
    billing_pincode: rec.customer_pincode ?? "",
    billing_state: rec.customer_state ?? "",
    billing_country: "India",
    billing_email: rec.customer_email ?? "",
    billing_phone: rec.customer_mobile_no || "9999999999",
    shipping_is_billing: true,
    print_label: true,
    order_items: [
      {
        name: rec.product_name ?? "",
        sku: rec.product_sku_id ?? "",
        units: rec.product_quantity ?? 1,
        selling_price: parseFloat(rec.product_price) || 0,
        discount: parseFloat(rec.product_discount) || 0,
        tax: parseFloat(rec.product_tax_rate) || 0,
        hsn: rec.product_hsn_code ?? "",
      },
    ],
    payment_method:
      rec.payment_method?.toUpperCase() === "COD" ? "COD" : "PREPAID",
    sub_total: parseFloat(rec.product_price) || 0,
    cod_collectible:
      rec.payment_method?.toUpperCase() === "COD"
        ? parseFloat(rec.cod_amount) || parseFloat(rec.product_price) || 0
        : 0,
    length: rec.package_length_cm ?? 10,
    breadth: rec.package_width_cm ?? 10,
    height: rec.package_height_cm ?? 10,
    weight: rec.package_weight_kg ?? 1,
    pickup_location: "Primary",
    warehouse_id: activeWarehouse?.warehouse_code || rec.warehouse_id || "",
    rto_warehouse_id: rtoSameAddress
      ? ""
      : activeWarehouse?.warehouse_code || rec.rto_warehouse_id || "",
    e_waybill_number: rec.e_waybill_number ?? "",
    vendor_details: {
      email: rec.customer_email ?? "",
      phone: rec.customer_mobile_no || "9999999999",
      name: rec.customer_name ?? "",
      address: rec.address_line_1 ?? "",
      address_2: rec.address_line_2 ?? "",
      city: rec.customer_city ?? "",
      state: rec.customer_state ?? "",
      country: "India",
      pin_code: rec.customer_pincode ?? "",
      pickup_location: "Primary",
    },
  };
}

// ── Create Shipment Modal ─────────────────────────────────────────────────────
function CreateShipmentModal({ row, isManual = false, onClose, onConfirm }) {
  const [addresses, setAddresses] = useState([]);
  const [selectedAddress, setSelectedAddress] = useState(null);
  const [rtoSameAddress, setRtoSameAddress] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [success, setSuccess] = useState(false);

  const [selectedCourier] = useState(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchAllAddresses();
        const all = res?.data?.data ?? res?.data ?? [];
        const active = all.filter((a) => a.is_active && !a.is_deleted);
        setAddresses(active);
        if (active.length > 0) setSelectedAddress(active[0]);
      } catch (err) {
        setError(err?.message || "Failed to load addresses.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);



  const handleConfirm = async () => {
    if (!selectedAddress) return;
    setConfirming(true);
    setError(null);
    try {
      const payload = isManual
        ? buildManualShipmentPayload(row, selectedAddress, rtoSameAddress)
        : buildShipmentPayload(row, selectedAddress, rtoSameAddress);

      // Set selected courier carrier_id
      if (selectedCourier) {
        payload.carrier_id = selectedCourier.carrier_id;
      }

      // Validate payload before sending to API
      const missingFields = validateShipmentPayload(payload);
      if (missingFields.length > 0) {
        setError(
          `Missing required information: ${missingFields.join(", ")}. Please ensure the order has complete address details.`,
        );
        setConfirming(false);
        return;
      }
      await onConfirm(payload);
      setSuccess(true);
      setTimeout(() => onClose(), 1200);
    } catch (err) {
      const msg = err?.response?.data?.message;
      const errorText = typeof msg === "string"
        ? msg
        : msg?.error?.message || err?.message || "Failed to create shipment.";
      setError(errorText);
    } finally {
      setConfirming(false);
    }
  };

  // Summary values differ between Shopify and Manual orders
  const orderName = isManual ? row.external_OrderId : row.orderName;
  const product = isManual ? row.product_name : row.product;
  const sku = isManual ? row.product_sku_id : row.sku;
  const qty = isManual ? row.product_quantity : row.stock;
  const amount = isManual ? row.product_price : row.totalPrice;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/40 p-3 py-6 sm:items-center sm:p-4"
      onClick={(e) => e.target === e.currentTarget && !confirming && onClose()}
    >
      <div className="max-h-[min(90vh,calc(100dvh-2rem))] w-full max-w-lg overflow-y-auto rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h2 className="text-base font-semibold text-gray-800">
            Create Shipment
          </h2>
          <button
            onClick={onClose}
            disabled={confirming}
            className="text-gray-400 hover:text-gray-600 transition-colors text-lg leading-none disabled:opacity-40"
          >
            ✕
          </button>
        </div>

        <div className="px-5 pt-3 pb-3 bg-gray-50 border-b">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">
            Order Details
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-700">
            <span>
              <span className="text-gray-400">Order:</span> {orderName}
            </span>
            <span>
              <span className="text-gray-400">Product:</span> {product}
            </span>
            <span>
              <span className="text-gray-400">SKU:</span> {sku}
            </span>
            <span>
              <span className="text-gray-400">Qty:</span> {qty}
            </span>
            <span>
              <span className="text-gray-400">Amount:</span> ₹{amount}
            </span>
          </div>
        </div>

        <div className="px-5 py-4">
          <p className="text-sm font-medium text-gray-600 mb-3">
            Select Pickup Address:
          </p>
          {loading ? (
            <p className="text-center py-8 text-gray-400 text-sm">
              Loading addresses…
            </p>
          ) : error && addresses.length === 0 ? (
            <p className="text-center py-8 text-red-500 text-sm">{error}</p>
          ) : addresses.length === 0 ? (
            <p className="text-center py-8 text-gray-400 text-sm">
              No active pickup addresses found.
            </p>
          ) : (
            <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
              {addresses.map((addr) => (
                <label
                  key={addr.warehouse_id}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    selectedAddress?.warehouse_id === addr.warehouse_id
                      ? "border-blue-500 bg-blue-50"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="pickup_address"
                    className="mt-0.5 accent-blue-600"
                    checked={
                      selectedAddress?.warehouse_id === addr.warehouse_id
                    }
                    onChange={() => setSelectedAddress(addr)}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-800">
                      {addr.name}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {addr.address}, {addr.city}, {addr.state}, {addr.country}{" "}
                      – {addr.pincode}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      Warehouse Code:{" "}
                      <span className="font-medium text-gray-600">
                        {addr.warehouse_code || (
                          <span className="text-amber-600 italic">
                            Not registered with courier
                          </span>
                        )}
                      </span>
                    </p>
                    <span className="inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                      Active
                    </span>
                  </div>
                </label>
              ))}
            </div>
          )}
          {error && addresses.length > 0 && (
            <p className="mt-2 text-red-500 text-xs">{error}</p>
          )}
        </div>

        {/* Courier Assignment */}
        {selectedAddress && (
          <div className="px-5 py-4 border-t">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Shipping method</p>
            <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
              {/* Selected method */}
              <div className="flex items-center gap-3 px-4 py-3 bg-gray-50">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-blue-600">
                  <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h4m0 0v4m0-4l-4 4m9-4a9 9 0 11-7.2 3.6" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">Auto-assign courier</p>
                  <p className="text-xs text-gray-500">Best available carrier will be selected at dispatch</p>
                </div>
                <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                  Enabled
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-col gap-4 border-t bg-gray-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <span className="text-xs font-medium text-gray-600">
              Use the same address for RTO?
            </span>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="rto"
                  checked={rtoSameAddress}
                  onChange={() => setRtoSameAddress(true)}
                  className="accent-blue-600"
                />
                Yes
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="rto"
                  checked={!rtoSameAddress}
                  onChange={() => setRtoSameAddress(false)}
                  className="accent-blue-600"
                />
                No
              </label>
            </div>
          </div>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!selectedAddress || confirming || loading || success}
            className="flex w-full shrink-0 items-center justify-center gap-2 rounded bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:py-2"
          >
            {success ? (
              <>
                <svg
                  className="w-3.5 h-3.5 text-green-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.5}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
                Done!
              </>
            ) : confirming ? (
              <>
                <svg
                  className="w-3.5 h-3.5 animate-spin"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                  />
                </svg>
                Processing…
              </>
            ) : (
              <>
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.5}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
                CONFIRM SHIPMENT
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Manual Order Detail Modal ─────────────────────────────────────────────────
function ManualOrderDetailModal({ record, onClose }) {
  const fields = [
    { label: "Order ID", value: record.order_id },
    { label: "External Order ID", value: record.external_OrderId },
    { label: "Product Name", value: record.product_name },
    { label: "SKU ID", value: record.product_sku_id },
    { label: "Quantity", value: record.product_quantity },
    {
      label: "Price",
      value: record.product_price ? `₹${record.product_price}` : "—",
    },
    {
      label: "Tax Rate",
      value: record.product_tax_rate ? `${record.product_tax_rate}%` : "—",
    },
    { label: "HSN Code", value: record.product_hsn_code || "—" },
    {
      label: "Discount",
      value: record.product_discount ? `₹${record.product_discount}` : "—",
    },
    { label: "Payment Method", value: record.payment_method },
    {
      label: "COD Amount",
      value: record.cod_amount ? `₹${record.cod_amount}` : "₹0.00",
    },
    { label: "Customer Name", value: record.customer_name },
    { label: "Customer Email", value: record.customer_email },
    { label: "Mobile", value: record.customer_mobile_no },
    { label: "Alternate No.", value: record.customer_alternate_no || "—" },
    { label: "Address Line 1", value: record.address_line_1 },
    { label: "Address Line 2", value: record.address_line_2 || "—" },
    { label: "City", value: record.customer_city || "—" },
    { label: "State", value: record.customer_state },
    { label: "Pincode", value: record.customer_pincode },
    { label: "Status", value: record.status || "—" },
    { label: "AWB Code", value: record.awb_code || "—" },
    { label: "Courier", value: record.tracking_carrier || "—" },
    { label: "Warehouse ID", value: record.warehouse_id },
    { label: "RTO Warehouse ID", value: record.rto_warehouse_id },
    { label: "Package ID", value: record.package_id },
    { label: "Length (cm)", value: record.package_length_cm ?? "—" },
    { label: "Width (cm)", value: record.package_width_cm ?? "—" },
    { label: "Height (cm)", value: record.package_height_cm ?? "—" },
    { label: "Weight (kg)", value: record.package_weight_kg },
    { label: "E-Waybill No.", value: record.e_waybill_number || "—" },
    { label: "Created At", value: formatOrderDate(record.created_at || record.createdAt) },
    { label: "Updated At", value: formatOrderDate(record.updated_at || record.updatedAt) },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-gray-800">
              Manual Order Details
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {record.external_OrderId}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-xl leading-none"
          >
            ✕
          </button>
        </div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
          {fields.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs font-medium text-gray-400">{label}</dt>
              <dd className="mt-0.5 text-sm text-gray-800 break-all">
                {value ?? "—"}
              </dd>
            </div>
          ))}
        </div>
        <div className="border-t px-5 py-3 flex justify-end">
          <button
            onClick={onClose}
            className="rounded bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function ManageOrder() {
  const [activeSection, setActiveSection] = useState("orders");
  const [activeOrderTab, setActiveOrderTab] = useState("All");
  const [activeSubTab, setActiveSubTab] = useState("New");
  const [slaStatus, setSlaStatus] = useState("");
  const [skuId, setSkuId] = useState("");
  const [showHighPriority, setShowHighPriority] = useState(false);
  const [shipmentModal, setShipmentModal] = useState(null);
  const [orders, setOrders] = useState([]);
  const [allOrdersForCount, setAllOrdersForCount] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState(null);
  const [bulkOrders, setBulkOrders] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkPage, setBulkPage] = useState(1);
  const [bulkLimit, setBulkLimit] = useState(20);
  const [bulkError, setBulkError] = useState(null);
  const [uploadState, setUploadState] = useState({});
  const fileRefs = useRef({});

  // Pagination — orders
  const [orderPage, setOrderPage] = useState(1);
  const [orderLimit, setOrderLimit] = useState(20);
  const [orderTotal, setOrderTotal] = useState(0);
  const [orderTotalPages, setOrderTotalPages] = useState(1);
  const [appliedSkuId, setAppliedSkuId] = useState("");
  const [appliedSla, setAppliedSlaStatus] = useState("");

  // ── Manual Orders state ──────────────────────────────────────────
  const [manualOrders, setManualOrders] = useState([]);
  const [manualLoading, setManualLoading] = useState(false);
  const [manualError, setManualError] = useState(null);
  const [manualPage, setManualPage] = useState(1);
  const [manualLimit, setManualLimit] = useState(20);
  const [manualTotal, setManualTotal] = useState(0);
  const [manualTotalPages, setManualTotalPages] = useState(1);
  const [manualDetailRecord, setManualDetailRecord] = useState(null);
  const [manualSearchSku, setManualSearchSku] = useState("");
  const [manualAppliedSku, setManualAppliedSku] = useState("");
  const [manualActiveTab, setManualActiveTab] = useState("All");
  // shipment modal for manual orders (separate from Shopify modal)
  const [manualShipmentModal, setManualShipmentModal] = useState(null);
  const [updatingManualOrders, setUpdatingManualOrders] = useState({});

  const STATUS_MAP = {
    All: [],
    Pending: ["Pending"],
    Dispatched: ["Dispatched"],
    "In Transit": ["In_Transit"],
    Delivered: ["Delivered"],
    Cancelled: ["Cancelled"],
    Refunded: ["Refunded"],
  };

  const isPending = (status) =>
    status === "Pending" || status === "pending_supplier";
  const isManualPending = (status) =>
    !status || status === "Pending" || status === "pending_supplier";

  const ORDER_TABS = Object.keys(STATUS_MAP).map((label) => ({ label }));
  const MANUAL_TABS = Object.keys(MANUAL_STATUS_MAP).map((label) => ({
    label,
  }));

  // ── Fetch: All orders for tab badge counts (only on section/sku change) ──
  useEffect(() => {
    if (activeSection !== "orders") return;
    const fetchAllForCounts = async () => {
      try {
        const allFilters = {};
        if (appliedSkuId) allFilters.sku = appliedSkuId;
        const allRes = await shopifyOrders(1, 1000, allFilters);
        const allResData = allRes?.data ?? allRes;
        setAllOrdersForCount(allResData?.data ?? []);
      } catch {
        // badge counts stay stale on error — acceptable
      }
    };
    fetchAllForCounts();
  }, [activeSection, appliedSkuId]);

  // ── Sub-tab to status mapping ──────────────────────────────────
  const SUB_TAB_STATUS_MAP = {
    New: ["Pending"],
    "Under Processing": ["Dispatched"],
  };

  // ── Fetch: Shopify orders (filtered by tab + sub-tab + paginated) ──
  useEffect(() => {
    if (activeSection !== "orders") return;
    const fetchOrders = async () => {
      setOrdersLoading(true);
      setOrdersError(null);
      try {
        // Build server-side filters
        const filters = {};
        if (appliedSkuId) filters.sku = appliedSkuId;
        if (appliedSla) filters.sla_status = appliedSla;
        // Map tab to server status values
        const allowedStatuses = STATUS_MAP[activeOrderTab];
        if (allowedStatuses && allowedStatuses.length > 0) {
          filters.status = allowedStatuses.join(',');
        } else {
          // When main tab is "All", apply sub-tab filter
          const subStatuses = SUB_TAB_STATUS_MAP[activeSubTab];
          if (subStatuses && subStatuses.length > 0) {
            filters.status = subStatuses.join(',');
          }
        }
        const res = await shopifyOrders(orderPage, orderLimit, filters);
        const resData = res?.data ?? res;
        setOrders(resData?.data ?? []);
        if (resData?.pagination) {
          setOrderTotal(resData.pagination.totalItems ?? 0);
          setOrderTotalPages(resData.pagination.totalPages ?? 1);
        } else {
          setOrderTotal((resData?.data ?? []).length);
          setOrderTotalPages(1);
        }
      } catch (err) {
        setOrdersError(err?.message || "Failed to fetch orders.");
      } finally {
        setOrdersLoading(false);
      }
    };
    fetchOrders();
  }, [activeSection, orderPage, orderLimit, appliedSkuId, appliedSla, activeOrderTab, activeSubTab]);

  // ── Fetch: Bulk orders ───────────────────────────────────────────
  useEffect(() => {
    if (activeSection !== "bulk") return;
    const fetchBulkOrders = async () => {
      setBulkLoading(true);
      setBulkError(null);
      try {
        const res = await getBulkOrders();
        setBulkOrders(res?.data?.data?.orders ?? []);
      } catch (err) {
        setBulkError(err?.message || "Failed to fetch bulk orders.");
      } finally {
        setBulkLoading(false);
      }
    };
    fetchBulkOrders();
  }, [activeSection]);

  // ── Fetch: Manual orders ─────────────────────────────────────────
  useEffect(() => {
    if (activeSection !== "manual") return;
    const fetchManualOrders = async () => {
      setManualLoading(true);
      setManualError(null);
      try {
        const res = await getManualOrders(manualPage, manualLimit);
        const resData = res?.data ?? res;
        const records = resData?.data?.records ?? resData?.records ?? [];
        setManualOrders(records);
        const pagination = resData?.data ?? resData;
        setManualTotal(pagination?.total ?? records.length);
        setManualTotalPages(pagination?.totalPages ?? 1);
      } catch (err) {
        setManualError(err?.message || "Failed to fetch manual orders.");
      } finally {
        setManualLoading(false);
      }
    };
    fetchManualOrders();
  }, [activeSection, manualPage, manualLimit]);

  // Flatten orders
  const tableRows = orders.flatMap((order) =>
    (order.items_json ?? []).map((item) => ({
      orderId: order.order_id,
      orderName: order.shopify_order_name,
      status: order.status,
      slaStatus: order.sla_status,
      createdAt: order.createdAt,
      customerEmail: order.customer_email,
      customerPhone: order.customer_phone,
      customerFirstName: order.customer_first_name,
      customerLastName: order.customer_last_name,
      shippingAddress: order.shipping_address,
      billingAddress: order.billing_address,
      totalPrice: order.total_price,
      currency: order.currency,
      paymentMethod: order.payment_method,
      product: item.title,
      sku: item.sku,
      stock: item.quantity,
      price: item.price,
      variantTitle: item.variantTitle,
      labelUrl: order.label_url,
      awbCode: order.awb_code,
      trackingNumber: order.tracking_number,
      courierName: order.tracking_carrier,
      trackingUrl: order.tracking_url,
    })),
  );
// console.log("tableRows", tableRows);

  const handleApplyFilters = () => {
    setAppliedSkuId(skuId.trim());
    setAppliedSlaStatus(slaStatus);
    setOrderPage(1);
  };

  const handleResetFilters = () => {
    setSlaStatus("");
    setSkuId("");
    setAppliedSkuId("");
    setAppliedSlaStatus("");
    setOrderPage(1);
  };

  // Status filtering is now server-side; only apply non-server filters client-side
  const filteredRows = tableRows;

  // Manual orders — client-side SKU + status filter
  const filteredManualOrders = manualOrders.filter((rec) => {
    if (
      manualAppliedSku &&
      !rec.product_sku_id
        ?.toLowerCase()
        .includes(manualAppliedSku.toLowerCase())
    )
      return false;
    const allowedStatuses = MANUAL_STATUS_MAP[manualActiveTab];
    if (allowedStatuses.length > 0) {
      const recStatus = rec.status ?? "Pending";
      if (!allowedStatuses.includes(recStatus)) return false;
    }
    return true;
  });

  const getCount = (label) => {
    // Always compute badge counts from cached all-orders data
    const statuses = STATUS_MAP[label];
    if (label === "All") return allOrdersForCount.length;
    return allOrdersForCount.filter((row) => statuses.includes(row.status)).length;
  };

  const getManualCount = (label) => {
    const statuses = MANUAL_STATUS_MAP[label];
    if (label === "All") return manualOrders.length;
    return manualOrders.filter((rec) => {
      const recStatus = rec.status ?? "Pending";
      return statuses.includes(recStatus);
    }).length;
  };

  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const downloadMenuRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(e.target))
        setShowDownloadMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const downloadCSV = (count) => {
    setShowDownloadMenu(false);
    const rows = count === "all" ? filteredRows : filteredRows.slice(0, count);
    if (!rows.length) return;
    const headers = [
      "Order ID", "Order Name", "Product", "SKU", "Variant", "Qty",
      "Price", "Status", "SLA", "AWB", "Courier", "Tracking URL",
      "Customer Name", "Email", "Phone", "Payment Method",
      "Total Price", "Currency", "Created At",
    ];
    const escape = (v) => {
      const s = String(v ?? "");
      return s.includes(",") || s.includes('"') || s.includes("\n")
        ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csvRows = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.orderId, r.orderName, r.product, r.sku, r.variantTitle, r.stock,
          r.price, r.status, r.slaStatus?.replace(/_/g, " ") ?? "",
          r.awbCode || r.trackingNumber || "", r.courierName || "",
          r.trackingUrl || "",
          [r.customerFirstName, r.customerLastName].filter(Boolean).join(" "),
          r.customerEmail || "", r.customerPhone || "",
          r.paymentMethod || "", r.totalPrice || "", r.currency || "",
          r.createdAt ? new Date(r.createdAt).toLocaleString() : "",
        ].map(escape).join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orders_${count === "all" ? "all" : `top${count}`}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadHistory = () => console.log("Downloading history…");

  const [updatingOrders, setUpdatingOrders] = useState({});

  const handleUpdateStatus = async (orderId, newStatus) => {
    setUpdatingOrders((prev) => ({ ...prev, [orderId]: true }));
    try {
      await updateOrderStatus(orderId, newStatus);
      setOrders((prev) =>
        prev.map((o) =>
          o.order_id === orderId ? { ...o, status: newStatus } : o,
        ),
      );
      // Keep badge counts in sync
      setAllOrdersForCount((prev) =>
        prev.map((o) =>
          o.order_id === orderId ? { ...o, status: newStatus } : o,
        ),
      );
    } catch (err) {
      alert(
        err?.response?.data?.error || err?.message || "Failed to update order",
      );
    } finally {
      setUpdatingOrders((prev) => ({ ...prev, [orderId]: false }));
    }
  };

  // ── Manual order status update ────────────────────────────────────
  const handleUpdateManualStatus = async (orderId, newStatus) => {
    setUpdatingManualOrders((prev) => ({ ...prev, [orderId]: true }));
    try {
      // Use updateManualOrderStatus if available, otherwise fall back to updateOrderStatus
      if (typeof updateManualOrderStatus === "function") {
        await updateManualOrderStatus(orderId, newStatus);
      } else {
        await updateOrderStatus(orderId, newStatus);
      }
      setManualOrders((prev) =>
        prev.map((o) =>
          o.order_id === orderId ? { ...o, status: newStatus } : o,
        ),
      );
    } catch (err) {
      alert(
        err?.response?.data?.error || err?.message || "Failed to update order",
      );
    } finally {
      setUpdatingManualOrders((prev) => ({ ...prev, [orderId]: false }));
    }
  };

  const handleConfirmShipment = async (payload) => {
    const res = await createShipment(payload);
    const data = res?.data?.data ?? res?.data;
    const updatedOrder = data?.order;
    if (updatedOrder) {
      setOrders((prev) =>
        prev.map((o) =>
          o.order_id === updatedOrder.order_id ? { ...o, ...updatedOrder } : o,
        ),
      );
    } else {
      setOrders((prev) =>
        prev.map((o) =>
          o.order_id === payload.order_id
            ? {
                ...o,
                status: "Dispatched",
                label_url: data?.shipment?.label_url ?? o.label_url,
              }
            : o,
        ),
      );
    }
    return res;
  };

  // ── Manual order confirm shipment ─────────────────────────────────
  const handleConfirmManualShipment = async (payload) => {
    const res = await createBulkOrderShipment(payload);
    const data = res?.data?.data ?? res?.data;
    const updatedOrder = data?.order;
    if (updatedOrder) {
      setManualOrders((prev) =>
        prev.map((o) =>
          o.order_id === updatedOrder.order_id ? { ...o, ...updatedOrder } : o,
        ),
      );
    } else {
      setManualOrders((prev) =>
        prev.map((o) =>
          o.order_id === payload.order_id
            ? {
                ...o,
                status: "Dispatched",
                awb_code: data?.shipment?.awb_code ?? o.awb_code,
                tracking_carrier:
                  data?.shipment?.courier_name ?? o.tracking_carrier,
                tracking_url: data?.shipment?.tracking_url ?? o.tracking_url,
                label_url: data?.shipment?.label_url ?? o.label_url,
              }
            : o,
        ),
      );
    }
    return res;
  };

  const handleDownloadLabel = async (row) => {
    try {
      // Prefer Velocity's pre-generated label URL
      if (row.labelUrl) {
        window.open(row.labelUrl, "_blank");
        return;
      }
      const awb = row.awbCode || row.trackingNumber;
      if (!awb) {
        alert("No AWB code found. Please create a shipment first.");
        return;
      }
      const res = await generateLabel(awb);
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      alert(
        err?.response?.data?.message ||
          err?.message ||
          "Failed to generate label.",
      );
    }
  };

  // ── Manual order label download ───────────────────────────────────
  const handleDownloadManualLabel = async (rec) => {
    try {
      const awb = rec.awb_code || rec.tracking_number;
      if (!awb) {
        alert("No AWB code found. Please create a shipment first.");
        return;
      }
      const res = await generateBulkOrderLabel(awb);
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      alert(
        err?.response?.data?.message ||
          err?.message ||
          "Failed to generate label.",
      );
    }
  };

  // ── AWB Tracking ──────────────────────────────────────────────────
  const [trackingModal, setTrackingModal] = useState(null);
  const [trackingData, setTrackingData] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);

  const handleTrackAWB = async (awb) => {
    if (!awb) return alert("No AWB code found.");
    setTrackingModal(awb);
    setTrackingLoading(true);
    setTrackingData(null);
    try {
      const res = await trackShipment([awb]);
      setTrackingData(res.data?.data || res.data);
    } catch (err) {
      setTrackingData({ error: err.response?.data?.message || err.message });
    } finally {
      setTrackingLoading(false);
    }
  };

  // ── Bulk upload handlers ──────────────────────────────────────────
  const handleFileChange = (orderId, newFiles) => {
    const newFileArray = Array.from(newFiles);
    const newPreviews = newFileArray.map((file) => ({
      file,
      url: URL.createObjectURL(file),
      name: file.name,
    }));
    setUploadState((prev) => {
      const existing = prev[orderId]?.previews || [];
      return {
        ...prev,
        [orderId]: {
          ...prev[orderId],
          files: [...(prev[orderId]?.files || []), ...newFileArray],
          previews: [...existing, ...newPreviews],
          error: null,
          success: false,
        },
      };
    });
  };

  const handleRemoveImage = (orderId, index) => {
    setUploadState((prev) => {
      const state = prev[orderId] || {};
      const previews = [...(state.previews || [])];
      const files = [...(state.files || [])];
      URL.revokeObjectURL(previews[index]?.url);
      previews.splice(index, 1);
      files.splice(index, 1);
      return {
        ...prev,
        [orderId]: { ...state, previews, files, error: null, success: false },
      };
    });
  };

  const handleNumberChange = (orderId, value) => {
    setUploadState((prev) => ({
      ...prev,
      [orderId]: {
        ...prev[orderId],
        number: value,
        error: null,
        success: false,
      },
    }));
  };

  const handleUpload = async (orderId) => {
    const state = uploadState[orderId] || {};
    const { files = [], number } = state;
    if (!files.length)
      return setUploadState((prev) => ({
        ...prev,
        [orderId]: { ...state, error: "Select at least one file." },
      }));
    if (!number)
      return setUploadState((prev) => ({
        ...prev,
        [orderId]: { ...state, error: "Enter Bilti number." },
      }));
    setUploadState((prev) => ({
      ...prev,
      [orderId]: { ...state, uploading: true, error: null, success: false },
    }));
    try {
      const formData = new FormData();
      files.forEach((file) => formData.append("biltiImages", file));
      formData.append("bilti_number", number);
      formData.append("order_id", orderId);
      await uploadBiltiDetails(formData);
      (uploadState[orderId]?.previews || []).forEach((p) =>
        URL.revokeObjectURL(p.url),
      );
      setUploadState((prev) => ({
        ...prev,
        [orderId]: {
          files: [],
          previews: [],
          number: "",
          success: true,
          uploading: false,
        },
      }));
      if (fileRefs.current[orderId]) fileRefs.current[orderId].value = "";
    } catch (err) {
      setUploadState((prev) => ({
        ...prev,
        [orderId]: {
          ...prev[orderId],
          uploading: false,
          error: err?.response?.data?.message || "Upload failed.",
        },
      }));
    }
  };

  // ── Render ────────────────────────────────────────────────────────
  return (
    <div className="w-full min-w-0 max-w-full">
      {/* Shopify Shipment Modal */}
      {shipmentModal && (
        <CreateShipmentModal
          row={shipmentModal}
          isManual={false}
          onClose={() => setShipmentModal(null)}
          onConfirm={handleConfirmShipment}
        />
      )}

      {/* Manual Shipment Modal */}
      {manualShipmentModal && (
        <CreateShipmentModal
          row={manualShipmentModal}
          isManual={true}
          onClose={() => setManualShipmentModal(null)}
          onConfirm={handleConfirmManualShipment}
        />
      )}

      {/* Manual Order Detail Modal */}
      {manualDetailRecord && (
        <ManualOrderDetailModal
          record={manualDetailRecord}
          onClose={() => setManualDetailRecord(null)}
        />
      )}

      {/* Section tabs */}
      <div className="mb-6 flex min-w-0 gap-1 overflow-x-auto border-b pb-px [-ms-overflow-style:none] [scrollbar-width:none] sm:gap-2 [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setActiveSection("orders")}
          className={`shrink-0 whitespace-nowrap px-3 py-2 text-xs font-semibold sm:px-4 sm:text-sm ${activeSection === "orders" ? "border-b-2 border-blue-600 text-blue-600" : "text-gray-500"}`}
        >
          Manage Orders
        </button>
        <button
          type="button"
          onClick={() => setActiveSection("bulk")}
          className={`shrink-0 whitespace-nowrap px-3 py-2 text-xs font-semibold sm:px-4 sm:text-sm ${activeSection === "bulk" ? "border-b-2 border-blue-600 text-blue-600" : "text-gray-500"}`}
        >
          Manage Bulk Orders
        </button>
        <button
          type="button"
          onClick={() => setActiveSection("manual")}
          className={`shrink-0 whitespace-nowrap px-3 py-2 text-xs font-semibold sm:px-4 sm:text-sm ${activeSection === "manual" ? "border-b-2 border-blue-600 text-blue-600" : "text-gray-500"}`}
        >
          Manual Orders
        </button>
      </div>

      {/* ── ORDERS SECTION ─────────────────────────────────────────── */}
      {activeSection === "orders" && (
        <>
          <div className="mb-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="shrink-0 text-base font-semibold sm:text-lg">
              Manage Orders
            </h2>
            <div className="flex min-w-0 w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
              <div className="relative" ref={downloadMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowDownloadMenu((v) => !v)}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-gray-300 px-3 py-2 text-xs text-gray-700 transition-colors hover:bg-gray-50 sm:w-auto sm:justify-start sm:py-1.5 sm:text-sm"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 4v11"
                    />
                  </svg>
                  Download Orders Data
                  <svg className="w-3 h-3 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {showDownloadMenu && (
                  <div className="absolute right-0 z-50 mt-1 w-44 rounded border border-gray-200 bg-white py-1 shadow-lg">
                    {[10, 20, 50, 100, "all"].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => downloadCSV(n)}
                        className="flex w-full items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                      >
                        {n === "all" ? `All (${filteredRows.length})` : `Top ${n}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleDownloadHistory}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-gray-300 px-3 py-2 text-xs text-gray-700 transition-colors hover:bg-gray-50 sm:w-auto sm:justify-start sm:py-1.5 sm:text-sm"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4l3 3M12 2a10 10 0 100 20A10 10 0 0012 2z"
                  />
                </svg>
                Download History
              </button>
            </div>
          </div>

          <div className="mb-3 flex min-w-0 gap-0 overflow-x-auto border-b [-ms-overflow-style:none] [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5">
            {ORDER_TABS.map(({ label }) => (
              <button
                type="button"
                key={label}
                onClick={() => { setActiveOrderTab(label); setOrderPage(1); }}
                className={`flex shrink-0 items-center gap-1 border-b-2 px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:gap-1.5 sm:px-4 sm:text-sm ${
                  activeOrderTab === label
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
              >
                {label}
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeOrderTab === label ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-600"}`}
                >
                  {getCount(label)}
                </span>
              </button>
            ))}
          </div>

          <div className="mb-3 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap gap-2">
              {["New", "Under Processing"].map((sub) => (
                <button
                  type="button"
                  key={sub}
                  onClick={() => { setActiveSubTab(sub); setOrderPage(1); }}
                  className={`flex min-w-0 items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm ${activeSubTab === sub ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
                >
                  {sub}
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${activeSubTab === sub ? "bg-white text-gray-900" : "bg-gray-300 text-gray-600"}`}
                  >
                    {allOrdersForCount.filter((row) => SUB_TAB_STATUS_MAP[sub].includes(row.status)).length}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4 flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <div className="flex min-w-0 w-full flex-col gap-1 sm:w-auto sm:min-w-[10rem]">
                <label className="text-xs font-medium text-gray-600">
                  SLA Status:
                </label>
                <select
                  value={slaStatus}
                  onChange={(e) => setSlaStatus(e.target.value)}
                  className="min-h-[2.5rem] w-full min-w-0 rounded border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 sm:min-w-[150px]"
                >
                  {SLA_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex min-w-0 w-full flex-col gap-1 sm:w-auto sm:min-w-[10rem]">
                <label className="text-xs font-medium text-gray-600">
                  SKU ID:
                </label>
                <input
                  type="text"
                  value={skuId}
                  onChange={(e) => setSkuId(e.target.value)}
                  placeholder="Enter SKU ID"
                  className="min-h-[2.5rem] w-full min-w-0 rounded border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 sm:min-w-[160px]"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyFilters}
                className="flex w-full items-center justify-center gap-1.5 rounded bg-gray-800 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-gray-900 sm:w-auto sm:py-2"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={handleResetFilters}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 sm:w-auto sm:py-2"
              >
                Reset
              </button>
            </div>
            <div className="flex min-w-0 flex-col gap-3 border-t border-gray-100 pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <label className="flex min-w-0 cursor-pointer select-none items-center gap-2">
                <div
                  role="switch"
                  tabIndex={0}
                  aria-checked={showHighPriority}
                  onClick={() => setShowHighPriority((p) => !p)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ")
                      setShowHighPriority((p) => !p);
                  }}
                  className={`relative h-5 w-10 shrink-0 rounded-full transition-colors ${showHighPriority ? "bg-pink-400" : "bg-gray-200"}`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${showHighPriority ? "translate-x-5" : "translate-x-0"}`}
                  />
                </div>
                <span className="text-xs font-medium leading-snug text-gray-600">
                  Show high priority orders
                </span>
              </label>

            </div>
          </div>

          {ordersLoading ? (
            <p className="text-center py-10 text-gray-500">Loading orders…</p>
          ) : ordersError ? (
            <p className="text-center py-10 text-red-500">{ordersError}</p>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="md:hidden">
                {filteredRows.length === 0 ? (
                  <p className="rounded border border-gray-200 py-10 text-center text-gray-400">
                    No rows
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {filteredRows.map((row, idx) => (
                      <li
                        key={`${row.orderId}-${idx}`}
                        className="min-w-0 rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            className="mt-1 shrink-0 rounded"
                            aria-label={`Select ${row.product}`}
                          />
                          <div className="min-w-0 flex-1 space-y-3">
                            <div>
                              <p className="break-words font-semibold text-gray-900">
                                {row.product}
                              </p>
                              {row.variantTitle && (
                                <p className="mt-0.5 break-words text-xs text-gray-500">
                                  {row.variantTitle}
                                </p>
                              )}
                              <p className="mt-1 text-xs text-gray-400">
                                {row.orderName}
                              </p>
                            </div>
                            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:text-sm">
                              <div className="min-w-0">
                                <dt className="text-gray-400">SKU</dt>
                                <dd className="break-all font-medium text-gray-700">
                                  {row.sku || "—"}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-gray-400">Stock</dt>
                                <dd className="font-medium text-gray-700">
                                  {row.stock}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-gray-400">Status</dt>
                                <dd className="break-words text-gray-600">
                                  {row.status?.replace(/_/g, " ")}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-gray-400">SLA</dt>
                                <dd>
                                  {row.slaStatus ? (
                                    <span
                                      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                        row.slaStatus === "breached"
                                          ? "bg-red-100 text-red-700"
                                          : row.slaStatus === "at_risk"
                                            ? "bg-amber-100 text-amber-700"
                                            : "bg-green-100 text-green-700"
                                      }`}
                                    >
                                      {row.slaStatus.replace(/_/g, " ")}
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                </dd>
                              </div>
                              {(row.awbCode || row.trackingNumber) && (
                                <div className="min-w-0">
                                  <dt className="text-gray-400">AWB</dt>
                                  <dd className="break-all font-medium text-blue-600">
                                    {row.trackingUrl ? (
                                      <a
                                        href={row.trackingUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="hover:underline"
                                      >
                                        {row.awbCode || row.trackingNumber}
                                      </a>
                                    ) : (
                                      row.awbCode || row.trackingNumber
                                    )}
                                  </dd>
                                </div>
                              )}
                              {row.courierName && (
                                <div>
                                  <dt className="text-gray-400">Courier</dt>
                                  <dd className="font-medium text-gray-700">
                                    {row.courierName}
                                  </dd>
                                </div>
                              )}
                            </dl>
                            <div className="flex flex-wrap gap-2 pt-1">
                              {isPending(row.status) && (
                                <button
                                  type="button"
                                  onClick={() => setShipmentModal(row)}
                                  className="flex w-full items-center justify-center gap-1.5 rounded bg-blue-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 sm:w-auto sm:py-2"
                                >
                                  Create Shipment
                                </button>
                              )}
                              {(row.awbCode || row.trackingNumber) &&
                                row.status === "Dispatched" && (
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadLabel(row)}
                                    className="flex w-full items-center justify-center gap-1.5 rounded bg-teal-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-700 sm:w-auto sm:py-2"
                                  >
                                    Download Label
                                  </button>
                                )}
                              {(row.awbCode || row.trackingNumber) &&
                                ![
                                  "Delivered",
                                  "Cancelled",
                                  "Refunded",
                                  "Hold",
                                ].includes(row.status) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleTrackAWB(
                                        row.awbCode || row.trackingNumber,
                                      )
                                    }
                                    className="flex w-full items-center justify-center gap-1.5 rounded bg-indigo-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 sm:w-auto sm:py-2"
                                  >
                                    Track
                                  </button>
                                )}
                              {["Pending", "pending_supplier", "Dispatched"].includes(row.status) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateStatus(row.orderId, "Hold")
                                  }
                                  disabled={updatingOrders[row.orderId]}
                                  className="flex w-full items-center justify-center gap-1.5 rounded bg-amber-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50 sm:w-auto sm:py-2"
                                >
                                  {updatingOrders[row.orderId] ? "..." : "Hold"}
                                </button>
                              )}
                              {[
                                "Delivered",
                                "Cancelled",
                                "Refunded",
                                "Hold",
                              ].includes(row.status) && (
                                <span className="text-xs text-gray-400 capitalize">
                                  {row.status}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Desktop table */}
              <div className="hidden min-w-0 w-full max-w-full overflow-x-auto rounded border border-gray-200 [-ms-overflow-style:auto] [scrollbar-width:thin] md:block">
                <table className="w-full min-w-[52rem] text-sm sm:min-w-[56rem]">
                  <thead>
                    <tr className="bg-teal-500 text-xs uppercase text-white">
                      <th className="w-8 px-2 py-3 sm:px-3">
                        <input type="checkbox" className="rounded" />
                      </th>
                      {ORDER_HEADERS.map((h) => (
                        <th
                          key={h}
                          className="whitespace-nowrap px-2 py-3 text-left font-semibold sm:px-3"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={ORDER_HEADERS.length + 1}
                          className="py-10 text-center text-gray-400"
                        >
                          No rows
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((row, idx) => (
                        <tr
                          key={`${row.orderId}-${idx}`}
                          className="border-t border-gray-100 hover:bg-gray-50"
                        >
                          <td className="px-2 py-3 sm:px-3">
                            <input type="checkbox" className="rounded" />
                          </td>
                          <td className="max-w-[14rem] px-2 py-3 sm:max-w-xs sm:px-3">
                            <div className="break-words font-medium text-gray-800">
                              {row.product}
                            </div>
                            <div className="text-xs text-gray-400">
                              {row.variantTitle}
                            </div>
                          </td>
                          <td className="px-2 py-3 text-gray-600 sm:px-3">
                            {row.sku}
                          </td>
                          <td className="px-2 py-3 text-gray-600 sm:px-3">
                            {row.stock}
                          </td>
                          <td className="px-2 py-3 sm:px-3">
                            <div className="text-gray-400">
                              {row.status?.replace(/_/g, " ")}
                            </div>
                          </td>
                          <td className="px-2 py-3 sm:px-3">
                            {row.slaStatus ? (
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  row.slaStatus === "breached"
                                    ? "bg-red-100 text-red-700"
                                    : row.slaStatus === "at_risk"
                                      ? "bg-amber-100 text-amber-700"
                                      : "bg-green-100 text-green-700"
                                }`}
                              >
                                {row.slaStatus.replace(/_/g, " ")}
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="px-2 py-3 text-gray-600 sm:px-3">
                            {row.awbCode || row.trackingNumber ? (
                              row.trackingUrl ? (
                                <a
                                  href={row.trackingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:underline text-xs font-medium"
                                >
                                  {row.awbCode || row.trackingNumber}
                                </a>
                              ) : (
                                <span className="text-xs font-medium">
                                  {row.awbCode || row.trackingNumber}
                                </span>
                              )
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="px-2 py-3 text-gray-600 sm:px-3">
                            {row.courierName || (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="px-2 py-3 sm:px-3">
                            <div className="flex flex-wrap gap-1.5">
                              {isPending(row.status) && (
                                <button
                                  type="button"
                                  onClick={() => setShipmentModal(row)}
                                  className="flex items-center gap-1.5 whitespace-nowrap rounded bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 sm:px-3"
                                >
                                  Create Shipment
                                </button>
                              )}
                              {(row.awbCode || row.trackingNumber) &&
                                row.status === "Dispatched" && (
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadLabel(row)}
                                    className="flex items-center gap-1.5 whitespace-nowrap rounded bg-teal-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-700 sm:px-3"
                                  >
                                    Download Label
                                  </button>
                                )}
                              {(row.awbCode || row.trackingNumber) &&
                                ![
                                  "Delivered",
                                  "Cancelled",
                                  "Refunded",
                                  "Hold",
                                ].includes(row.status) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleTrackAWB(
                                        row.awbCode || row.trackingNumber,
                                      )
                                    }
                                    className="flex items-center gap-1.5 whitespace-nowrap rounded bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 sm:px-3"
                                  >
                                    Track
                                  </button>
                                )}
                              {["Pending", "pending_supplier", "Dispatched"].includes(row.status) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateStatus(row.orderId, "Hold")
                                  }
                                  disabled={updatingOrders[row.orderId]}
                                  className="flex items-center gap-1.5 whitespace-nowrap rounded bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50 sm:px-3"
                                >
                                  {updatingOrders[row.orderId] ? "..." : "Hold"}
                                </button>
                              )}
                              {[
                                "Delivered",
                                "Cancelled",
                                "Refunded",
                                "Hold",
                              ].includes(row.status) && (
                                <span className="text-xs text-gray-400 capitalize">
                                  {row.status}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={orderPage}
                totalPages={orderTotalPages}
                total={orderTotal}
                limit={orderLimit}
                onPageChange={(p) => setOrderPage(p)}
                onLimitChange={(l) => {
                  setOrderLimit(l);
                  setOrderPage(1);
                }}
              />
            </>
          )}
        </>
      )}

      {/* ── BULK ORDERS SECTION ────────────────────────────────────── */}
      {activeSection === "bulk" && (
        <>
          <h2 className="mb-4 text-base font-semibold sm:text-lg">
            Manage Bulk Orders
          </h2>
          {bulkLoading ? (
            <p className="text-center py-6 text-gray-500">Loading...</p>
          ) : bulkError ? (
            <p className="text-center py-6 text-red-500">{bulkError}</p>
          ) : bulkOrders.length === 0 ? (
            <p className="text-center py-6 text-gray-400">No orders found</p>
          ) : (
            <>
              {bulkOrders.slice((bulkPage - 1) * bulkLimit, bulkPage * bulkLimit).map((order) => {
                const orderId = order.orderId;
                const state = uploadState[orderId] || {};
                const previews = state.previews || [];
                return (
                  <div
                    key={orderId}
                    className="mb-4 border border-gray-300 rounded-lg overflow-hidden"
                  >
                    <div className="flex flex-col gap-1 bg-gray-100 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                      <span className="min-w-0 break-all text-sm font-semibold">
                        Order #{orderId}
                      </span>
                      <span className="shrink-0 text-xs text-gray-500">
                        {order.status}
                      </span>
                    </div>
                    <div className="p-3">
                      <BulkOrderTable orders={[order]} />
                    </div>
                    <div className="border-t bg-gray-50 p-3 space-y-3">
                      {previews.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {previews.map((preview, idx) => (
                            <div
                              key={idx}
                              className="relative w-16 h-16 rounded border border-gray-300 overflow-hidden group shadow-sm"
                            >
                              <img
                                src={preview.url}
                                alt={preview.name}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute bottom-0 left-0 right-0 bg-black/60 text-white text-[9px] px-1 py-0.5 truncate opacity-0 group-hover:opacity-100 transition-opacity">
                                {preview.name}
                              </div>
                              <button
                                onClick={() => handleRemoveImage(orderId, idx)}
                                className="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500 text-white rounded-full text-[10px] leading-none flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                                title="Remove"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                          <div className="w-16 h-16 flex flex-col items-center justify-center rounded border border-dashed border-gray-300 text-gray-400 text-xs text-center leading-tight">
                            <span className="text-lg font-bold text-gray-600">
                              {previews.length}
                            </span>
                            image{previews.length !== 1 ? "s" : ""}
                          </div>
                        </div>
                      )}
                      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
                        <div className="w-full min-w-0 sm:w-auto">
                          <button
                            type="button"
                            onClick={() => fileRefs.current[orderId]?.click()}
                            className="flex w-full items-center justify-center gap-1.5 rounded border border-dashed border-blue-400 px-3 py-2 text-xs text-blue-600 transition-colors hover:bg-blue-50 sm:w-auto sm:justify-start"
                          >
                            {previews.length > 0
                              ? "Add more images"
                              : "Choose images"}
                          </button>
                          <input
                            ref={(el) => (fileRefs.current[orderId] = el)}
                            type="file"
                            multiple
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              handleFileChange(orderId, e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </div>
                        <input
                          type="text"
                          value={state.number || ""}
                          onChange={(e) =>
                            handleNumberChange(orderId, e.target.value)
                          }
                          placeholder="Bilti number"
                          className="min-h-[2.5rem] w-full min-w-0 rounded border border-gray-300 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 sm:max-w-xs sm:flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpload(orderId)}
                          disabled={state.uploading}
                          className="w-full rounded bg-blue-600 px-4 py-2.5 text-xs text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:py-2"
                        >
                          {state.uploading ? "Uploading…" : "Upload"}
                        </button>
                      </div>
                      {state.error && (
                        <p className="text-red-500 text-xs">{state.error}</p>
                      )}
                      {state.success && (
                        <p className="text-green-600 text-xs font-medium">
                          ✓ Uploaded successfully.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
              <Pagination
                page={bulkPage}
                totalPages={Math.ceil(bulkOrders.length / bulkLimit) || 1}
                total={bulkOrders.length}
                limit={bulkLimit}
                onPageChange={(p) => setBulkPage(p)}
                onLimitChange={(l) => { setBulkLimit(l); setBulkPage(1); }}
              />
            </>
          )}
        </>
      )}

      {/* ── MANUAL ORDERS SECTION ─────────────────────────────────── */}
      {activeSection === "manual" && (
        <>
          <div className="mb-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="shrink-0 text-base font-semibold sm:text-lg">
              Manual Orders
            </h2>
            <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
              <input
                type="text"
                value={manualSearchSku}
                onChange={(e) => setManualSearchSku(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" &&
                  setManualAppliedSku(manualSearchSku.trim())
                }
                placeholder="Filter by SKU…"
                className="min-h-[2.25rem] w-full min-w-0 rounded border border-gray-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400 sm:w-44"
              />
              <button
                type="button"
                onClick={() => setManualAppliedSku(manualSearchSku.trim())}
                className="shrink-0 rounded bg-gray-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-900"
              >
                Search
              </button>
              {manualAppliedSku && (
                <button
                  type="button"
                  onClick={() => {
                    setManualSearchSku("");
                    setManualAppliedSku("");
                  }}
                  className="shrink-0 rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Status tabs — same as Manage Orders */}
          <div className="mb-3 flex min-w-0 gap-0 overflow-x-auto border-b [-ms-overflow-style:none] [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1.5">
            {MANUAL_TABS.map(({ label }) => (
              <button
                type="button"
                key={label}
                onClick={() => setManualActiveTab(label)}
                className={`flex shrink-0 items-center gap-1 border-b-2 px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:gap-1.5 sm:px-4 sm:text-sm ${
                  manualActiveTab === label
                    ? "border-violet-600 text-violet-600"
                    : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
              >
                {label}
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${manualActiveTab === label ? "bg-violet-100 text-violet-700" : "bg-gray-100 text-gray-600"}`}
                >
                  {getManualCount(label)}
                </span>
              </button>
            ))}
          </div>

          {manualLoading ? (
            <p className="text-center py-10 text-gray-500">
              Loading manual orders…
            </p>
          ) : manualError ? (
            <p className="text-center py-10 text-red-500">{manualError}</p>
          ) : (
            <>
              {/* Summary bar */}
              <div className="mb-3 flex items-center gap-2 text-xs text-gray-500">
                <span>
                  Showing{" "}
                  <span className="font-semibold text-gray-700">
                    {filteredManualOrders.length}
                  </span>{" "}
                  of{" "}
                  <span className="font-semibold text-gray-700">
                    {manualTotal}
                  </span>{" "}
                  record{manualTotal !== 1 ? "s" : ""}
                </span>
                {manualAppliedSku && (
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-blue-700 font-medium">
                    SKU: {manualAppliedSku}
                  </span>
                )}
              </div>

              {/* Mobile cards */}
              <div className="md:hidden space-y-3">
                {filteredManualOrders.length === 0 ? (
                  <p className="rounded border border-gray-200 py-10 text-center text-gray-400">
                    No records found
                  </p>
                ) : (
                  filteredManualOrders.map((rec) => {
                    const recStatus = rec.status ?? "Pending";
                    const awb = rec.awb_code || rec.tracking_number;
                    return (
                      <div
                        key={rec.order_id}
                        className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="break-words font-semibold text-gray-900 text-sm">
                              {rec.product_name}
                            </p>
                            <p className="text-xs text-gray-400 mt-0.5 break-all">
                              {rec.external_OrderId}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              rec.payment_method === "Prepaid"
                                ? "bg-green-100 text-green-700"
                                : "bg-orange-100 text-orange-700"
                            }`}
                          >
                            {rec.payment_method}
                          </span>
                        </div>
                        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                          <div>
                            <dt className="text-gray-400">SKU</dt>
                            <dd className="font-medium text-gray-700 break-all">
                              {rec.product_sku_id || "—"}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-gray-400">Qty</dt>
                            <dd className="font-medium text-gray-700">
                              {rec.product_quantity}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-gray-400">Price</dt>
                            <dd className="font-medium text-gray-700">
                              ₹{rec.product_price}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-gray-400">Weight</dt>
                            <dd className="font-medium text-gray-700">
                              {rec.package_weight_kg} kg
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-gray-400">Status</dt>
                            <dd className="font-medium text-gray-700 capitalize">
                              {recStatus.replace(/_/g, " ")}
                            </dd>
                          </div>
                          {awb && (
                            <div className="col-span-2">
                              <dt className="text-gray-400">AWB</dt>
                              <dd className="font-medium text-blue-600 break-all">
                                {rec.tracking_url ? (
                                  <a
                                    href={rec.tracking_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:underline"
                                  >
                                    {awb}
                                  </a>
                                ) : (
                                  awb
                                )}
                              </dd>
                            </div>
                          )}
                          {rec.tracking_carrier && (
                            <div>
                              <dt className="text-gray-400">Courier</dt>
                              <dd className="font-medium text-gray-700">
                                {rec.tracking_carrier}
                              </dd>
                            </div>
                          )}
                          <div className="col-span-2">
                            <dt className="text-gray-400">Customer</dt>
                            <dd className="font-medium text-gray-700">
                              {rec.customer_name} — {rec.customer_mobile_no}
                            </dd>
                          </div>
                          <div className="col-span-2">
                            <dt className="text-gray-400">Location</dt>
                            <dd className="text-gray-600">
                              {rec.address_line_1}, {rec.customer_state}{" "}
                              {rec.customer_pincode}
                            </dd>
                          </div>
                        </dl>

                        {/* Action buttons — same logic as Manage Orders */}
                        <div className="flex flex-wrap gap-2 pt-1">
                          {isManualPending(recStatus) && (
                            <button
                              type="button"
                              onClick={() => setManualShipmentModal(rec)}
                              className="flex w-full items-center justify-center gap-1.5 rounded bg-blue-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 sm:w-auto sm:py-2"
                            >
                              Create Shipment
                            </button>
                          )}
                          {recStatus === "Dispatched" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateManualStatus(
                                  rec.order_id,
                                  "In_Transit",
                                )
                              }
                              disabled={updatingManualOrders[rec.order_id]}
                              className="flex w-full items-center justify-center gap-1.5 rounded bg-indigo-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50 sm:w-auto sm:py-2"
                            >
                              {updatingManualOrders[rec.order_id]
                                ? "Updating..."
                                : "Mark In Transit"}
                            </button>
                          )}
                          {recStatus === "In_Transit" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateManualStatus(
                                  rec.order_id,
                                  "Delivered",
                                )
                              }
                              disabled={updatingManualOrders[rec.order_id]}
                              className="flex w-full items-center justify-center gap-1.5 rounded bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 sm:w-auto sm:py-2"
                            >
                              {updatingManualOrders[rec.order_id]
                                ? "Updating..."
                                : "Mark Delivered"}
                            </button>
                          )}
                          {awb &&
                            ![
                              "Delivered",
                              "Cancelled",
                              "Refunded",
                              "Hold",
                            ].includes(recStatus) && (
                              <button
                                type="button"
                                onClick={() => handleDownloadManualLabel(rec)}
                                className="flex w-full items-center justify-center gap-1.5 rounded bg-teal-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-teal-700 sm:w-auto sm:py-2"
                              >
                                Download Label
                              </button>
                            )}
                          {awb &&
                            ![
                              "Delivered",
                              "Cancelled",
                              "Refunded",
                              "Hold",
                            ].includes(recStatus) && (
                              <button
                                type="button"
                                onClick={() => handleTrackAWB(awb)}
                                className="flex w-full items-center justify-center gap-1.5 rounded bg-indigo-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 sm:w-auto sm:py-2"
                              >
                                Track
                              </button>
                            )}
                          {![
                            "Delivered",
                            "Cancelled",
                            "Refunded",
                            "Hold",
                            "pending_supplier",
                          ].includes(recStatus) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateManualStatus(rec.order_id, "Hold")
                              }
                              disabled={updatingManualOrders[rec.order_id]}
                              className="flex w-full items-center justify-center gap-1.5 rounded bg-amber-600 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50 sm:w-auto sm:py-2"
                            >
                              {updatingManualOrders[rec.order_id]
                                ? "..."
                                : "Hold"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setManualDetailRecord(rec)}
                            className="flex w-full items-center justify-center gap-1.5 rounded border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 sm:w-auto"
                          >
                            View Details
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop table */}
              <div className="hidden min-w-0 w-full max-w-full overflow-x-auto rounded border border-gray-200 [-ms-overflow-style:auto] [scrollbar-width:thin] md:block">
                <table className="w-full text-sm" style={{ minWidth: "80rem" }}>
                  <thead>
                    <tr className="bg-violet-600 text-xs uppercase text-white">
                      {MANUAL_ORDER_HEADERS.map((h) => (
                        <th
                          key={h}
                          className="whitespace-nowrap px-3 py-3 text-left font-semibold"
                        >
                          {h}
                        </th>
                      ))}
                      <th className="whitespace-nowrap px-3 py-3 text-left font-semibold">
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredManualOrders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={MANUAL_ORDER_HEADERS.length + 1}
                          className="py-10 text-center text-gray-400"
                        >
                          No records found
                        </td>
                      </tr>
                    ) : (
                      filteredManualOrders.map((rec) => {
                        const recStatus = rec.status ?? "Pending";
                        const awb = rec.awb_code || rec.tracking_number;
                        return (
                          <tr
                            key={rec.order_id}
                            className="border-t border-gray-100 hover:bg-gray-50"
                          >
                            {/* Order ID */}
                            <td className="px-3 py-3 max-w-[9rem]">
                              <span
                                className="block truncate text-xs text-gray-500 font-mono"
                                title={rec.order_id}
                              >
                                {rec.order_id?.slice(0, 12)}…
                              </span>
                            </td>
                            {/* External Order ID */}
                            <td className="px-3 py-3 max-w-[11rem]">
                              <span
                                className="block truncate text-xs font-medium text-blue-700"
                                title={rec.external_OrderId}
                              >
                                {rec.external_OrderId}
                              </span>
                            </td>
                            {/* Product */}
                            <td className="px-3 py-3 max-w-[10rem]">
                              <span
                                className="block truncate font-medium text-gray-800"
                                title={rec.product_name}
                              >
                                {rec.product_name}
                              </span>
                            </td>
                            {/* SKU */}
                            <td className="px-3 py-3 text-gray-600 font-mono text-xs">
                              {rec.product_sku_id || "—"}
                            </td>
                            {/* Qty */}
                            <td className="px-3 py-3 text-gray-600 text-center">
                              {rec.product_quantity}
                            </td>
                            {/* Price */}
                            <td className="px-3 py-3 text-gray-800 font-medium whitespace-nowrap">
                              ₹{rec.product_price}
                            </td>
                            {/* Tax Rate */}
                            <td className="px-3 py-3 text-gray-600">
                              {rec.product_tax_rate
                                ? `${rec.product_tax_rate}%`
                                : "—"}
                            </td>
                            {/* Payment */}
                            <td className="px-3 py-3">
                              <span
                                className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${
                                  rec.payment_method === "Prepaid"
                                    ? "bg-green-100 text-green-700"
                                    : "bg-orange-100 text-orange-700"
                                }`}
                              >
                                {rec.payment_method}
                              </span>
                            </td>
                            {/* Customer */}
                            <td className="px-3 py-3 max-w-[9rem]">
                              <span className="block truncate font-medium text-gray-800">
                                {rec.customer_name}
                              </span>
                              <span className="block text-xs text-gray-400 truncate">
                                {rec.customer_email}
                              </span>
                            </td>
                            {/* Mobile */}
                            <td className="px-3 py-3 text-gray-600 whitespace-nowrap">
                              {rec.customer_mobile_no}
                            </td>
                            {/* City / State */}
                            <td className="px-3 py-3 max-w-[8rem]">
                              <span className="block truncate text-gray-700">
                                {[rec.customer_city, rec.customer_state]
                                  .filter(Boolean)
                                  .join(", ") || "—"}
                              </span>
                            </td>
                            {/* Pincode */}
                            <td className="px-3 py-3 text-gray-600 font-mono text-xs">
                              {rec.customer_pincode}
                            </td>
                            {/* Warehouse */}
                            <td className="px-3 py-3 text-gray-700 font-medium text-xs">
                              {rec.warehouse_id}
                            </td>
                            {/* Package ID */}
                            <td className="px-3 py-3 text-gray-600 text-xs">
                              {rec.package_id}
                            </td>
                            {/* Weight */}
                            <td className="px-3 py-3 text-gray-600 text-xs whitespace-nowrap">
                              {rec.package_weight_kg} kg
                            </td>
                            {/* Status */}
                            <td className="px-3 py-3">
                              <span
                                className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap capitalize ${
                                  recStatus === "Delivered"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : recStatus === "Dispatched"
                                      ? "bg-blue-100 text-blue-700"
                                      : recStatus === "In_Transit"
                                        ? "bg-indigo-100 text-indigo-700"
                                        : recStatus === "Hold"
                                          ? "bg-amber-100 text-amber-700"
                                          : recStatus === "Cancelled" ||
                                              recStatus === "Refunded"
                                            ? "bg-red-100 text-red-700"
                                            : "bg-gray-100 text-gray-600"
                                }`}
                              >
                                {recStatus.replace(/_/g, " ")}
                              </span>
                            </td>
                            {/* AWB */}
                            <td className="px-3 py-3 text-gray-600 text-xs">
                              {awb ? (
                                rec.tracking_url ? (
                                  <a
                                    href={rec.tracking_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-blue-600 hover:underline font-medium"
                                  >
                                    {awb}
                                  </a>
                                ) : (
                                  <span className="font-medium">{awb}</span>
                                )
                              ) : (
                                <span className="text-gray-400">—</span>
                              )}
                            </td>
                            {/* Courier */}
                            <td className="px-3 py-3 text-gray-600 text-xs">
                              {rec.tracking_carrier || (
                                <span className="text-gray-400">—</span>
                              )}
                            </td>
                            {/* Created At */}
                            <td className="px-3 py-3 text-gray-500 text-xs whitespace-nowrap">
                              {formatOrderDate(rec.created_at || rec.createdAt)}
                            </td>
                            {/* Actions */}
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {isManualPending(recStatus) && (
                                  <button
                                    type="button"
                                    onClick={() => setManualShipmentModal(rec)}
                                    className="flex items-center gap-1 whitespace-nowrap rounded bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                                  >
                                    Create Shipment
                                  </button>
                                )}
                                {recStatus === "Dispatched" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateManualStatus(
                                        rec.order_id,
                                        "In_Transit",
                                      )
                                    }
                                    disabled={
                                      updatingManualOrders[rec.order_id]
                                    }
                                    className="flex items-center gap-1 whitespace-nowrap rounded bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
                                  >
                                    {updatingManualOrders[rec.order_id]
                                      ? "..."
                                      : "In Transit"}
                                  </button>
                                )}
                                {recStatus === "In_Transit" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateManualStatus(
                                        rec.order_id,
                                        "Delivered",
                                      )
                                    }
                                    disabled={
                                      updatingManualOrders[rec.order_id]
                                    }
                                    className="flex items-center gap-1 whitespace-nowrap rounded bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    {updatingManualOrders[rec.order_id]
                                      ? "..."
                                      : "Delivered"}
                                  </button>
                                )}
                                {awb &&
                                  ![
                                    "Delivered",
                                    "Cancelled",
                                    "Refunded",
                                    "Hold",
                                  ].includes(recStatus) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDownloadManualLabel(rec)
                                      }
                                      className="flex items-center gap-1 whitespace-nowrap rounded bg-teal-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-700"
                                    >
                                      Download Label
                                    </button>
                                  )}
                                {awb &&
                                  ![
                                    "Delivered",
                                    "Cancelled",
                                    "Refunded",
                                    "Hold",
                                  ].includes(recStatus) && (
                                    <button
                                      type="button"
                                      onClick={() => handleTrackAWB(awb)}
                                      className="flex items-center gap-1 whitespace-nowrap rounded bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
                                    >
                                      Track
                                    </button>
                                  )}
                                {![
                                  "Delivered",
                                  "Cancelled",
                                  "Refunded",
                                  "Hold",
                                  "pending_supplier",
                                ].includes(recStatus) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateManualStatus(
                                        rec.order_id,
                                        "Hold",
                                      )
                                    }
                                    disabled={
                                      updatingManualOrders[rec.order_id]
                                    }
                                    className="flex items-center gap-1 whitespace-nowrap rounded bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
                                  >
                                    {updatingManualOrders[rec.order_id]
                                      ? "..."
                                      : "Hold"}
                                  </button>
                                )}
                                {[
                                  "Delivered",
                                  "Cancelled",
                                  "Refunded",
                                  "Hold",
                                ].includes(recStatus) && (
                                  <span className="text-xs text-gray-400 capitalize">
                                    {recStatus.replace(/_/g, " ")}
                                  </span>
                                )}
                              </div>
                            </td>
                            {/* View Details */}
                            <td className="px-3 py-3">
                              <button
                                type="button"
                                onClick={() => setManualDetailRecord(rec)}
                                className="whitespace-nowrap rounded border border-violet-300 bg-violet-50 px-2.5 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-100 transition-colors"
                              >
                                View
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <Pagination
                page={manualPage}
                totalPages={manualTotalPages}
                total={manualTotal}
                limit={manualLimit}
                onPageChange={(p) => setManualPage(p)}
                onLimitChange={(l) => {
                  setManualLimit(l);
                  setManualPage(1);
                }}
              />
            </>
          )}
        </>
      )}

      {/* ── AWB Tracking Modal ────────────────────────────────────── */}
      {trackingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h3 className="text-lg font-semibold text-gray-800">
                Tracking — {trackingModal}
              </h3>
              <button
                onClick={() => {
                  setTrackingModal(null);
                  setTrackingData(null);
                }}
                className="text-2xl text-gray-400 hover:text-gray-600"
              >
                ×
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-5">
              {trackingLoading ? (
                <div className="flex items-center justify-center py-8">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                </div>
              ) : trackingData?.error ? (
                <p className="text-center text-red-500">{trackingData.error}</p>
              ) : trackingData ? (
                <TrackingTimeline data={trackingData} />
              ) : (
                <p className="text-center text-gray-500">No tracking data.</p>
              )}
            </div>
            <div className="border-t px-5 py-3 text-right">
              <button
                onClick={() => {
                  setTrackingModal(null);
                  setTrackingData(null);
                }}
                className="rounded bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tracking Timeline ─────────────────────────────────────────────────────────
function TrackingTimeline({ data }) {
  let events = [];
  let shipmentInfo = null;

  if (data?.result) {
    const awbKey = Object.keys(data.result)[0];
    const awbData = data.result[awbKey]?.tracking_data;
    if (awbData) {
      events = awbData.shipment_track_activities || [];
      shipmentInfo = awbData.shipment_track?.[0] || null;
    }
  } else if (Array.isArray(data)) {
    events = data;
  } else if (data?.tracking_data?.shipment_track_activities) {
    events = data.tracking_data.shipment_track_activities;
    shipmentInfo = data.tracking_data.shipment_track?.[0] || null;
  }

  if (events.length === 0 && !shipmentInfo) {
    return (
      <p className="text-center text-gray-500">No tracking events found.</p>
    );
  }

  return (
    <div className="space-y-4">
      {shipmentInfo && (
        <div className="rounded-lg bg-gray-50 p-3 text-sm space-y-1">
          <p>
            <span className="font-medium text-gray-600">Status:</span>{" "}
            <span className="capitalize font-semibold text-gray-800">
              {shipmentInfo.current_status?.replace(/_/g, " ")}
            </span>
          </p>
          {shipmentInfo.origin && (
            <p>
              <span className="font-medium text-gray-600">Origin:</span>{" "}
              {shipmentInfo.origin}
            </p>
          )}
          {shipmentInfo.destination && (
            <p>
              <span className="font-medium text-gray-600">Destination:</span>{" "}
              {shipmentInfo.destination}
            </p>
          )}
          {shipmentInfo.consignee_name && (
            <p>
              <span className="font-medium text-gray-600">Consignee:</span>{" "}
              {shipmentInfo.consignee_name}
            </p>
          )}
        </div>
      )}
      <ol className="relative border-l-2 border-blue-200 ml-3">
        {events.map((ev, i) => (
          <li key={i} className="mb-6 ml-6">
            <span className="absolute -left-2 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 ring-4 ring-white">
              <span className="h-2 w-2 rounded-full bg-white" />
            </span>
            <div className="text-sm">
              <p className="font-medium text-gray-800">
                {ev.activity || ev.status || ev.Status || "Update"}
              </p>
              {(ev.location || ev.Location) && (
                <p className="text-xs text-gray-500">
                  {ev.location || ev.Location}
                </p>
              )}
              {(ev.date || ev.Date || ev["sr-status-date"]) && (
                <p className="text-xs text-gray-400">
                  {new Date(
                    ev.date || ev.Date || ev["sr-status-date"],
                  ).toLocaleString()}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
