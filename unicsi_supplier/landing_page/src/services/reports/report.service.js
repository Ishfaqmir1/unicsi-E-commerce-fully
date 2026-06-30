import api from "../../api";

export const fetchReportOverview = (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return api.get(`/suppliers/reports/overview${query ? `?${query}` : ""}`);
};

export const fetchSalesTimeSeries = (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return api.get(`/suppliers/reports/sales${query ? `?${query}` : ""}`);
};

export const fetchTopProducts = (params = {}) => {
  const query = new URLSearchParams(params).toString();
  return api.get(`/suppliers/reports/top-products${query ? `?${query}` : ""}`);
};

export const exportReport = (reportType, params = {}) => {
  const query = new URLSearchParams({ report_type: reportType, ...params }).toString();
  return api.get(`/suppliers/reports/export${query ? `?${query}` : ""}`, {
    responseType: "arraybuffer",
  });
};

export const fetchDownloadHistory = () => {
  return api.get("/suppliers/reports/download-history");
};
