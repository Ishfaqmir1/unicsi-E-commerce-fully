import React, { useState, useEffect } from "react";
import {
  fetchReportOverview,
  fetchSalesTimeSeries,
  fetchTopProducts,
  exportReport,
  fetchDownloadHistory,
} from "../services/reports/report.service";

const GRADIENT = "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)";
const ROWS_PER_PAGE = 5;
const PRODUCTS_PER_PAGE = ROWS_PER_PAGE;

function formatCurrency(val) {
  const n = Number(val) || 0;
  return "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function downloadCSV(filename, headers, rows) {
  const csvContent = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function SkeletonBox({ width = 80, height = 16 }) {
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 6,
        background: "linear-gradient(90deg, #e0f4f7 25%, #f0fafb 50%, #e0f4f7 75%)",
        backgroundSize: "200% 100%",
        animation: "shimmer 1.5s infinite",
      }}
    />
  );
}

function StatCard({ label, value, sub }) {
  return (
    <div
      style={{
        background: "#fff",
        borderRadius: 14,
        border: "1.5px solid #e0f4f7",
        padding: "20px 22px",
        flex: "1 1 200px",
        minWidth: 180,
        boxShadow: "0 2px 12px rgba(0,151,178,0.06)",
      }}
    >
      <div style={{ fontSize: "0.8rem", color: "#777", fontWeight: 600, marginBottom: 6 }}>
        {label}
      </div>
      <div style={{ fontSize: "1.6rem", fontWeight: 800, color: "#111" }}>{value}</div>
      {sub && (
        <div style={{ fontSize: "0.78rem", color: "#0097b2", fontWeight: 500, marginTop: 4 }}>
          {sub}
        </div>
      )}
    </div>
  );
}

export default function ReportsTable() {
  const [overview, setOverview] = useState(null);
  const [sales, setSales] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState({ start_date: "", end_date: "" });
  const [groupBy, setGroupBy] = useState("day");
  const [productPage, setProductPage] = useState(1);
  const [salesPage, setSalesPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [downloading, setDownloading] = useState(null);
  const [downloadHistory, setDownloadHistory] = useState([]);

  async function loadData() {
    setLoading(true);
    setProductPage(1);
    setSalesPage(1);
    setHistoryPage(1);
    try {
      const params = {};
      if (dateRange.start_date) params.start_date = dateRange.start_date;
      if (dateRange.end_date) params.end_date = dateRange.end_date;

      const [overviewRes, salesRes, productsRes] = await Promise.all([
        fetchReportOverview(params),
        fetchSalesTimeSeries({ ...params, group_by: groupBy }),
        fetchTopProducts(params),
      ]);

      setOverview(overviewRes.data?.data || null);
      setSales(salesRes.data?.data || []);
      setTopProducts(productsRes.data?.data || []);

      // Load download history
      try {
        const histRes = await fetchDownloadHistory();
        const hist = histRes.data?.data || [];
        hist.sort((a, b) => new Date(b.downloaded_at).getTime() - new Date(a.downloaded_at).getTime());
        setDownloadHistory(hist);
      } catch {}
    } catch {
      // silently handle
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [dateRange, groupBy]);

  async function handleDownload(reportType, startDate, endDate) {
    if (downloading) return;
    setDownloading(reportType);
    try {
      const params = {};
      if (startDate) params.start_date = startDate;
      else if (dateRange.start_date) params.start_date = dateRange.start_date;
      if (endDate) params.end_date = endDate;
      else if (dateRange.end_date) params.end_date = dateRange.end_date;
      const res = await exportReport(reportType, params);
      const blob = new Blob([res.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateStr = new Date().toISOString().slice(0, 10);
      const range = dateRange.start_date && dateRange.end_date
        ? `(${dateRange.start_date}_${dateRange.end_date})`
        : "";
      const label = reportType === "sales" ? "SalesReport" : reportType === "gst" ? "GST_Report" : "Aggregated_Report";
      a.href = url;
      a.download = `${label}_${dateStr}${range}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      // Refresh download history after successful download
      try {
        const histRes = await fetchDownloadHistory();
        setDownloadHistory(histRes.data?.data || []);
      } catch {}
    } catch {
      alert("Failed to download report. Please try again.");
    } finally {
      setDownloading(null);
    }
  }

  const orders = overview?.orders || {};
  const revenue = overview?.revenue || {};
  const products = overview?.products || {};
  const returns = overview?.returns || {};

  return (
    <div
      style={{
        minHeight: "100vh",
        width: "100%",
        boxSizing: "border-box",
        background: "#f4fbfc",
        padding: "clamp(16px, 4vw, 28px) clamp(16px, 4vw, 32px)",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 24,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "#000", margin: 0 }}>
            Reports
          </h1>
          <p style={{ color: "#555", margin: "4px 0 0", fontSize: "0.9rem" }}>
            Overview of your store performance and sales data.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="date"
            value={dateRange.start_date}
            onChange={(e) => setDateRange((p) => ({ ...p, start_date: e.target.value }))}
            style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid #d0eef3", fontSize: "0.85rem", outline: "none" }}
          />
          <span style={{ color: "#999", fontSize: "0.85rem" }}>to</span>
          <input
            type="date"
            value={dateRange.end_date}
            onChange={(e) => setDateRange((p) => ({ ...p, end_date: e.target.value }))}
            style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid #d0eef3", fontSize: "0.85rem", outline: "none" }}
          />
          <select
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value)}
            style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid #d0eef3", fontSize: "0.85rem", outline: "none", cursor: "pointer" }}
          >
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
          </select>
          <button
            onClick={() => handleDownload("sales")}
            disabled={!!downloading}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              background: downloading ? "#ccc" : GRADIENT,
              color: "#fff",
              fontSize: "0.85rem",
              fontWeight: 700,
              border: "none",
              cursor: downloading ? "not-allowed" : "pointer",
            }}
          >
            {downloading === "sales" ? "Downloading..." : "↓ Sales Report"}
          </button>
          <button
            onClick={() => handleDownload("gst")}
            disabled={!!downloading}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              background: downloading ? "#ccc" : GRADIENT,
              color: "#fff",
              fontSize: "0.85rem",
              fontWeight: 700,
              border: "none",
              cursor: downloading ? "not-allowed" : "pointer",
            }}
          >
            {downloading === "gst" ? "Downloading..." : "↓ GST Report"}
          </button>
          <button
            onClick={() => handleDownload("aggregated")}
            disabled={!!downloading}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              background: downloading ? "#ccc" : GRADIENT,
              color: "#fff",
              fontSize: "0.85rem",
              fontWeight: 700,
              border: "none",
              cursor: downloading ? "not-allowed" : "pointer",
            }}
          >
            {downloading === "aggregated" ? "Downloading..." : "↓ Aggregated"}
          </button>
        </div>
      </div>

      <style>{`@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>

      {loading ? (
        <div>
          {/* Skeleton Stats Cards */}
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 28 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} style={{ background: "#fff", borderRadius: 14, border: "1.5px solid #e0f4f7", padding: "20px 22px", flex: "1 1 200px", minWidth: 180 }}>
                <SkeletonBox width={90} height={12} />
                <div style={{ marginTop: 10 }}><SkeletonBox width={120} height={24} /></div>
                <div style={{ marginTop: 8 }}><SkeletonBox width={100} height={12} /></div>
              </div>
            ))}
          </div>
          {/* Skeleton Sales Table */}
          <div style={{ background: "#fff", borderRadius: 16, border: "1.5px solid #e0f4f7", marginBottom: 28, overflow: "hidden" }}>
            <div style={{ background: "#e0f4f7", padding: "14px 24px", display: "grid", gridTemplateColumns: "1fr 100px 100px 100px 120px 120px", gap: 12 }}>
              {Array.from({ length: 6 }).map((_, i) => <SkeletonBox key={i} width={60} height={12} />)}
            </div>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 100px 100px 100px 120px 120px", gap: 12, padding: "12px 24px", borderTop: "1px solid #e0f4f7" }}>
                {Array.from({ length: 6 }).map((_, j) => <SkeletonBox key={j} width={70} height={14} />)}
              </div>
            ))}
          </div>
          {/* Skeleton Top Products */}
          <div style={{ background: "#fff", borderRadius: 16, border: "1.5px solid #e0f4f7", overflow: "hidden" }}>
            <div style={{ padding: "18px 24px", borderBottom: "1.5px solid #e0f4f7" }}><SkeletonBox width={160} height={18} /></div>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 120px 100px 120px 100px", gap: 12, padding: "12px 24px", borderTop: "1px solid #e0f4f7" }}>
                {Array.from({ length: 5 }).map((_, j) => <SkeletonBox key={j} width={70} height={14} />)}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Stats Cards */}
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 28 }}>
            <StatCard label="Total Orders" value={Number(orders.total_orders || 0).toLocaleString()} sub={`${orders.delivered || 0} delivered · ${orders.pending || 0} pending`} />
            <StatCard label="Total Revenue" value={formatCurrency(revenue.total_revenue)} sub={`Avg: ${formatCurrency(revenue.avg_order_value)}`} />
            <StatCard label="Your Payout" value={formatCurrency(revenue.total_payout)} sub={`Shipping: ${formatCurrency(revenue.total_shipping)}`} />
            <StatCard label="Products" value={Number(products.total_products || 0).toLocaleString()} sub={`${products.approved || 0} approved · ${products.active || 0} active`} />
            <StatCard label="Returns" value={Number(returns.total_returns || 0).toLocaleString()} sub={`Refunded: ${formatCurrency(returns.total_refund)}`} />
          </div>

          {/* Sales Time Series */}
          <div style={{ background: "#fff", borderRadius: 16, border: "1.5px solid #e0f4f7", boxShadow: "0 2px 16px rgba(0,151,178,0.08)", marginBottom: 28, overflow: "hidden" }}>
            <div style={{ background: GRADIENT, padding: "14px 24px", display: "grid", gridTemplateColumns: "1fr 100px 100px 100px 120px 120px", gap: 12, minWidth: 680 }}>
              {["Period", "Orders", "Delivered", "Cancelled", "Revenue", "Payout"].map((h) => (
                <span key={h} style={{ fontSize: "0.76rem", fontWeight: 700, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em" }}>{h}</span>
              ))}
            </div>
            <div style={{ overflowX: "auto" }}>
              {sales.length === 0 ? (
                <div style={{ padding: "40px 24px", textAlign: "center", color: "#888", fontSize: "0.9rem" }}>No sales data for this period.</div>
              ) : (
                sales
                  .slice((salesPage - 1) * ROWS_PER_PAGE, salesPage * ROWS_PER_PAGE)
                  .map((row, i) => (
                  <div key={row.period} style={{ display: "grid", gridTemplateColumns: "1fr 100px 100px 100px 120px 120px", gap: 12, padding: "12px 24px", background: i % 2 === 0 ? "#fff" : "#f8fdfe", borderTop: "1px solid #e0f4f7", minWidth: 680, fontSize: "0.88rem" }}>
                    <span style={{ fontWeight: 600, color: "#333" }}>{row.period}</span>
                    <span>{row.total_orders}</span>
                    <span style={{ color: "#2e7d1e" }}>{row.delivered}</span>
                    <span style={{ color: "#c62828" }}>{row.cancelled}</span>
                    <span style={{ fontWeight: 600 }}>{formatCurrency(row.revenue)}</span>
                    <span style={{ color: "#0097b2", fontWeight: 600 }}>{formatCurrency(row.payout)}</span>
                  </div>
                ))
              )}
            </div>            {sales.length > ROWS_PER_PAGE && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 24px", borderTop: "1.5px solid #e0f4f7", fontSize: "0.85rem" }}>
                <span style={{ color: "#888" }}>
                  Showing {(salesPage - 1) * ROWS_PER_PAGE + 1}–{Math.min(salesPage * ROWS_PER_PAGE, sales.length)} of {sales.length}
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => setSalesPage((p) => Math.max(1, p - 1))}
                    disabled={salesPage === 1}
                    style={{ padding: "6px 14px", borderRadius: 6, border: "1.5px solid #d0eef3", background: "#fff", fontSize: "0.85rem", cursor: salesPage === 1 ? "not-allowed" : "pointer", opacity: salesPage === 1 ? 0.4 : 1 }}
                  >
                    ← Prev
                  </button>
                  <button
                    onClick={() => setSalesPage((p) => Math.min(Math.ceil(sales.length / ROWS_PER_PAGE), p + 1))}
                    disabled={salesPage >= Math.ceil(sales.length / ROWS_PER_PAGE)}
                    style={{ padding: "6px 14px", borderRadius: 6, border: "1.5px solid #d0eef3", background: "#fff", fontSize: "0.85rem", cursor: salesPage >= Math.ceil(sales.length / ROWS_PER_PAGE) ? "not-allowed" : "pointer", opacity: salesPage >= Math.ceil(sales.length / ROWS_PER_PAGE) ? 0.4 : 1 }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}          </div>

          {/* Top Products */}
          <div style={{ background: "#fff", borderRadius: 16, border: "1.5px solid #e0f4f7", boxShadow: "0 2px 16px rgba(0,151,178,0.08)", overflow: "hidden" }}>
            <div style={{ padding: "18px 24px", borderBottom: "1.5px solid #e0f4f7" }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "#111" }}>Top Selling Products</h2>
            </div>
            <div style={{ background: GRADIENT, padding: "12px 24px", display: "grid", gridTemplateColumns: "2fr 120px 100px 120px 100px", gap: 12, minWidth: 600 }}>
              {["Product", "SKU", "Qty Sold", "Revenue", "Orders"].map((h) => (
                <span key={h} style={{ fontSize: "0.76rem", fontWeight: 700, color: "#fff", textTransform: "uppercase", letterSpacing: "0.06em" }}>{h}</span>
              ))}
            </div>
            <div style={{ overflowX: "auto" }}>
              {topProducts.length === 0 ? (
                <div style={{ padding: "40px 24px", textAlign: "center", color: "#888", fontSize: "0.9rem" }}>No product data available.</div>
              ) : (
                topProducts
                  .slice((productPage - 1) * PRODUCTS_PER_PAGE, productPage * PRODUCTS_PER_PAGE)
                  .map((p, i) => (
                  <div key={p.product_id || i} style={{ display: "grid", gridTemplateColumns: "2fr 120px 100px 120px 100px", gap: 12, padding: "12px 24px", background: i % 2 === 0 ? "#fff" : "#f8fdfe", borderTop: "1px solid #e0f4f7", minWidth: 600, fontSize: "0.88rem" }}>
                    <span style={{ fontWeight: 600, color: "#333", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.product_title}</span>
                    <span style={{ color: "#666", fontSize: "0.82rem" }}>{p.sku || "—"}</span>
                    <span>{Number(p.total_qty_sold || 0).toLocaleString()}</span>
                    <span style={{ fontWeight: 600 }}>{formatCurrency(p.total_revenue)}</span>
                    <span>{p.order_count}</span>
                  </div>
                ))
              )}
            </div>
            {topProducts.length > PRODUCTS_PER_PAGE && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 24px", borderTop: "1.5px solid #e0f4f7", fontSize: "0.85rem" }}>
                <span style={{ color: "#888" }}>
                  Showing {(productPage - 1) * PRODUCTS_PER_PAGE + 1}–{Math.min(productPage * PRODUCTS_PER_PAGE, topProducts.length)} of {topProducts.length}
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => setProductPage((p) => Math.max(1, p - 1))}
                    disabled={productPage === 1}
                    style={{ padding: "6px 14px", borderRadius: 6, border: "1.5px solid #d0eef3", background: "#fff", fontSize: "0.85rem", cursor: productPage === 1 ? "not-allowed" : "pointer", opacity: productPage === 1 ? 0.4 : 1 }}
                  >
                    ← Prev
                  </button>
                  <button
                    onClick={() => setProductPage((p) => Math.min(Math.ceil(topProducts.length / PRODUCTS_PER_PAGE), p + 1))}
                    disabled={productPage >= Math.ceil(topProducts.length / PRODUCTS_PER_PAGE)}
                    style={{ padding: "6px 14px", borderRadius: 6, border: "1.5px solid #d0eef3", background: "#fff", fontSize: "0.85rem", cursor: productPage >= Math.ceil(topProducts.length / PRODUCTS_PER_PAGE) ? "not-allowed" : "pointer", opacity: productPage >= Math.ceil(topProducts.length / PRODUCTS_PER_PAGE) ? 0.4 : 1 }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Download History Section */}
          <div style={{ background: "#fff", borderRadius: 14, border: "1.5px solid #e0f4f7", overflow: "hidden", boxShadow: "0 2px 12px rgba(0,151,178,0.06)" }}>
            <h2 style={{ margin: 0, padding: "18px 24px 12px", fontSize: "1.05rem", fontWeight: 700, color: "#222" }}>Download History</h2>
            <div style={{ display: "grid", gridTemplateColumns: "120px 2fr 150px 160px 80px", gap: 12, padding: "10px 24px", background: "#f0fafb", fontWeight: 700, fontSize: "0.8rem", color: "#555", borderBottom: "1.5px solid #e0f4f7", minWidth: 500 }}>
              <span>Report Type</span>
              <span>File Name</span>
              <span>Date Range</span>
              <span>Downloaded At</span>
              <span>Action</span>
            </div>
            {downloadHistory.length === 0 ? (
              <div style={{ padding: "40px 24px", textAlign: "center", color: "#888", fontSize: "0.9rem" }}>No download history yet.</div>
            ) : (
              downloadHistory
                .slice((historyPage - 1) * ROWS_PER_PAGE, historyPage * ROWS_PER_PAGE)
                .map((h, i) => (
                <div key={h.id} style={{ display: "grid", gridTemplateColumns: "120px 2fr 150px 160px 80px", gap: 12, padding: "12px 24px", background: i % 2 === 0 ? "#fff" : "#f8fdfe", borderTop: "1px solid #e0f4f7", minWidth: 500, fontSize: "0.85rem", alignItems: "center" }}>
                  <span style={{ textTransform: "capitalize", fontWeight: 600, color: "#0097b2" }}>{h.report_type}</span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#333" }}>{h.file_name}</span>
                  <span style={{ color: "#666" }}>{h.start_date && h.end_date ? `${h.start_date} → ${h.end_date}` : "All time"}</span>
                  <span style={{ color: "#666" }}>{new Date(h.downloaded_at).toLocaleString()}</span>
                  <button
                    onClick={() => handleDownload(h.report_type, h.start_date, h.end_date)}
                    disabled={!!downloading}
                    style={{
                      padding: "5px 12px",
                      borderRadius: 6,
                      background: downloading ? "#ccc" : "#0097b2",
                      color: "#fff",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      border: "none",
                      cursor: downloading ? "not-allowed" : "pointer",
                    }}
                  >
                    View
                  </button>
                </div>
              ))
            )}
            {downloadHistory.length > ROWS_PER_PAGE && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 24px", borderTop: "1.5px solid #e0f4f7", fontSize: "0.85rem" }}>
                <span style={{ color: "#888" }}>
                  Showing {(historyPage - 1) * ROWS_PER_PAGE + 1}–{Math.min(historyPage * ROWS_PER_PAGE, downloadHistory.length)} of {downloadHistory.length}
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    disabled={historyPage === 1}
                    style={{ padding: "6px 14px", borderRadius: 6, border: "1.5px solid #d0eef3", background: "#fff", fontSize: "0.85rem", cursor: historyPage === 1 ? "not-allowed" : "pointer", opacity: historyPage === 1 ? 0.4 : 1 }}
                  >
                    ← Prev
                  </button>
                  <button
                    onClick={() => setHistoryPage((p) => Math.min(Math.ceil(downloadHistory.length / ROWS_PER_PAGE), p + 1))}
                    disabled={historyPage >= Math.ceil(downloadHistory.length / ROWS_PER_PAGE)}
                    style={{ padding: "6px 14px", borderRadius: 6, border: "1.5px solid #d0eef3", background: "#fff", fontSize: "0.85rem", cursor: historyPage >= Math.ceil(downloadHistory.length / ROWS_PER_PAGE) ? "not-allowed" : "pointer", opacity: historyPage >= Math.ceil(downloadHistory.length / ROWS_PER_PAGE) ? 0.4 : 1 }}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
