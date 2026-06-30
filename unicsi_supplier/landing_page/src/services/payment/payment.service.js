import api from "../../api";

export const fetchWalletBalance = () => {
  return api.get("/suppliers/wallet/balance");
};

export const fetchTransactions = (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return api.get(`/suppliers/wallet/transactions${query ? `?${query}` : ""}`);
};

export const fetchSettlements = (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return api.get(`/suppliers/wallet/settlements${query ? `?${query}` : ""}`);
};
