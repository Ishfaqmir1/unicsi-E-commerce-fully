// src/services/profile/profile.service.js
import api from "../../api";

export const fetchProfile = () => {
  return api.get("/suppliers/profile/personalDetails");
};

export const fetchSupplierKycStatus = () => {
  return api.get("/suppliers/kyc/status");
};

export const submitSupplierKyc = () => {
  return api.post("/suppliers/kyc/submit");
};

export const fetchBankDetails = () => {
  return api.get("/suppliers/stores/bankAccountDetails");
};

export const updatePersonalDetails = (data) => {
  return api.put("/suppliers/profile/personalDetails", data);
};

export const changeSupplierPassword = (data) => {
  return api.put("/suppliers/profile/changePassword", data);
};

export const AddBankDetails = (data) => {
  return api.post("/suppliers/stores/bankAccountDetails", data);
};

export const updateBankDetails = (data) => {
  return api.put("/suppliers/stores/bankAccountDetails", data);
};

export const AddGstDetails = (data) => {
  return api.post("/suppliers/stores/gstDetails", data);
};

export const getGstDetails = () => {
  return api.get("/suppliers/stores/gstDetails");
};

export const updateGstDetails = (data) => {
  return api.put("/suppliers/stores/gstDetails", data);
};

export const getBulkOrders = async () => {
  const data = await api.get("suppliers/bulk-orders");
  return data;
};

export const uploadBiltiDetails = async (formData) => {
  return await api.post("suppliers/upload-bilti", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
};

export const getRequestProducts = async () => {
  const data = await api.get("suppliers/source-requests/submitted");
  return data;
};

export const getSupplierProfile = async () => {
  return await api.get("suppliers/profile/personalDetails");
};

// profile.service.js

export const postSaveNewAddress = async (formData) => {
  return await api.post("suppliers/stores/warehouses", formData);
};
export const getSaveNewAddressById = async (warehouseId) => {
  return await api.get(`suppliers/stores/warehouses/${warehouseId}`);
};
export const fetchAllAddresses = async () => {
  return await api.get("suppliers/stores/warehouses");
};
export const putNewAddressById = async (warehouseId, formData) => {
  return await api.put(`suppliers/stores/warehouses/${warehouseId}`, formData);
};

export const toggleWarehouseStatus = async (warehouseId, isActive) => {
  return await api.put(`suppliers/stores/warehouses/${warehouseId}/toggle`, {
    is_active: isActive,
  });
};

export const deleteNewAddressById = async (warehouseId) => {
  return await api.delete(`suppliers/stores/warehouses/${warehouseId}`);
};

export const shopifyOrders = async (page = 1, limit = 20, { sku, status, sla_status } = {}) => {
  let url = `suppliers/stores/shopify-orders?page=${page}&limit=${limit}`;
  if (sku) url += `&sku=${encodeURIComponent(sku)}`;
  if (status) url += `&status=${encodeURIComponent(status)}`;
  if (sla_status) url += `&sla_status=${encodeURIComponent(sla_status)}`;
  return await api.get(url);
};

export const updateOrderStatus = async (orderId, status) => {
  return await api.put(`suppliers/stores/shopify-orders/${orderId}/status`, {
    status,
  });
};

export const updateManualOrderStatus = async (orderId, status) => {
  return await api.put(`suppliers/stores/bulk-orders/${orderId}/status`, {
    status,
  });
};

export const createShipment = async (payload) => {
  return await api.post("velocity/shipment/forward", payload);
};

export const createBulkOrderShipment = async (payload) => {
  return await api.post("velocity/upload-bulk-order/shipment/forward", payload);
}
export const fetchAvailableCouriers = async (params) => {
  return await api.post("velocity/couriers/available", params);
};

export const generateLabel = async (shipmentId) => {
  return await api.post(
    "suppliers/stores/generate-label",
    { shipmentId },
    { responseType: "blob" },
  );
};

export const generateBulkOrderLabel = async (shipmentId) => {
  return await api.post(
    "suppliers/stores/bulk-orders/generate-label",
    { shipmentId },
    { responseType: "blob" },
  );
};

export const trackShipment = async (awbs) => {
  return await api.post("velocity/track", { awbs });
};

export const ndrReattempt = async (awb, options = {}) => {
  return await api.post("velocity/ndr/reattempt", { awb, ...options });
};

export const ndrRto = async (awb) => {
  return await api.post("velocity/ndr/rto", { awb });
};

export const fetchNdrCases = async (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return await api.get(`suppliers/stores/ndr-cases${query ? `?${query}` : ""}`);
};

export const getManualOrders = async (page = 1, limit = 20, supplierId) => {
  let resolvedSupplierId = supplierId;

  if (!resolvedSupplierId) {
    const profileRes = await getSupplierProfile();
    resolvedSupplierId = profileRes?.data?.data?.supplier_id;
  }

  if (!resolvedSupplierId) {
    throw new Error("Supplier ID not found.");
  }

  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  }).toString();

  return await api.get(
    `suppliers/bulk-order-uploads/${resolvedSupplierId}?${query}`,
  );
};
