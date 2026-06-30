"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  IndianRupee,
  Package,
  RotateCcw,
  SearchX,
  TrendingUp,
} from "lucide-react";

function formatCurrency(val: string | number) {
  const n = Number(val) || 0;
  return "Rs " + n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

type SalesRow = {
  period: string;
  total_orders: string;
  delivered: string;
  cancelled: string;
  revenue: string;
  margin: string;
  shipping: string;
};

type ProductRow = {
  product_id: string;
  product_title: string;
  sku: string;
  total_qty_sold: string;
  total_revenue: string;
  order_count: string;
};

type ReportsPayload = {
  overview: Record<string, Record<string, string>> | null;
  sales: SalesRow[];
  topProducts: ProductRow[];
};

const ReportsPage = () => {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [groupBy, setGroupBy] = useState("day");

  const { data, isFetching } = useQuery({
    queryKey: ["dropshipper-reports", startDate, endDate, groupBy],
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<ReportsPayload> => {
      const params = new URLSearchParams();
      if (startDate) params.set("start_date", startDate);
      if (endDate) params.set("end_date", endDate);
      const qs = params.toString();

      const salesParams = new URLSearchParams(params);
      salesParams.set("group_by", groupBy);

      const [overviewRes, salesRes, productsRes] = await Promise.all([
        apiClient.get(`dropshipper/reports/overview${qs ? `?${qs}` : ""}`),
        apiClient.get(`dropshipper/reports/sales?${salesParams.toString()}`),
        apiClient.get(`dropshipper/reports/top-products${qs ? `?${qs}` : ""}`),
      ]);

      return {
        overview: overviewRes?.data || null,
        sales: salesRes?.data || [],
        topProducts: productsRes?.data || [],
      };
    },
  });

  const overview = data?.overview ?? null;
  const sales = data?.sales ?? [];
  const topProducts = data?.topProducts ?? [];

  const orders = overview?.orders || {};
  const revenue = overview?.revenue || {};
  const returns = overview?.returns || {};

  const statCards = [
    {
      label: "Total Orders",
      value: Number(orders.total_orders || 0).toLocaleString(),
      helper: `${orders.delivered || 0} delivered | ${orders.pending || 0} pending`,
      icon: Package,
      tone: "bg-[#e8fbff] text-[#007d96]",
    },
    {
      label: "Total Revenue",
      value: formatCurrency(revenue.total_revenue),
      helper: `Avg order ${formatCurrency(revenue.avg_order_value)}`,
      icon: IndianRupee,
      tone: "bg-[#ebf8e5] text-[#2f9700]",
    },
    {
      label: "Your Margin",
      value: formatCurrency(revenue.total_margin),
      helper: `Shipping ${formatCurrency(revenue.total_shipping)}`,
      icon: TrendingUp,
      tone: "bg-cyan-50 text-[#0097b2]",
    },
    {
      label: "Returns",
      value: Number(returns.total_returns || 0).toLocaleString(),
      helper: `Refunded ${formatCurrency(returns.total_refund)}`,
      icon: RotateCcw,
      tone: "bg-red-50 text-red-600",
    },
  ];

  return (
    <div className="space-y-5 p-2 sm:p-3">
      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <div className="h-1.5 bg-linear-to-r from-[#0097b2] to-[#7ed957]" />
        <div className="flex flex-col gap-5 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#e8fbff] px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#007d96] ring-1 ring-[#0097b2]/10">
              <BarChart3 className="h-3.5 w-3.5" />
              Store analytics
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
              Reports
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              Track orders, revenue, returns, and top products for the selected period.
            </p>
          </div>

          <div className="grid w-full gap-3 sm:grid-cols-[1fr_1fr_auto] lg:w-auto">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-500">Start date</span>
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm font-medium text-slate-800 outline-none transition focus:border-[#0097b2] focus:ring-2 focus:ring-[#0097b2]/15"
                />
              </div>
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-500">End date</span>
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm font-medium text-slate-800 outline-none transition focus:border-[#0097b2] focus:ring-2 focus:ring-[#0097b2]/15"
                />
              </div>
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-500">Group by</span>
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value)}
                className="h-10 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none transition focus:border-[#0097b2] focus:ring-2 focus:ring-[#0097b2]/15 sm:w-36"
              >
                <option value="day">Daily</option>
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
              </select>
            </label>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[#0097b2]/30 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
                    {card.label}
                  </p>
                  <p className="mt-2 truncate text-2xl font-extrabold text-slate-950">
                    {card.value}
                  </p>
                </div>
                <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${card.tone}`}>
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-xs font-medium text-slate-500">{card.helper}</p>
            </div>
          );
        })}
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div>
            <h2 className="text-base font-bold text-slate-950">Sales Trend</h2>
            <p className="text-xs text-slate-500">Orders and margin by selected period</p>
          </div>
          {isFetching && (
            <span className="rounded-full bg-[#e8fbff] px-2.5 py-1 text-xs font-bold text-[#007d96]">
              Updating
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          {sales.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
              <SearchX className="h-9 w-9 text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">No sales data for this period</p>
              <p className="text-xs text-slate-500">Try changing the date range or grouping.</p>
            </div>
          ) : (
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  {["Period", "Orders", "Delivered", "Cancelled", "Revenue", "Margin"].map((h) => (
                    <th key={h} className="px-5 py-3 text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.map((row) => (
                  <tr key={row.period} className="transition hover:bg-[#f7fcfd]">
                    <td className="px-5 py-3 font-semibold text-slate-900">{row.period}</td>
                    <td className="px-5 py-3 text-slate-700">{row.total_orders}</td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        {row.delivered}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-red-600">{row.cancelled}</td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{formatCurrency(row.revenue)}</td>
                    <td className="px-5 py-3 font-bold text-[#007d96]">{formatCurrency(row.margin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div>
            <h2 className="text-base font-bold text-slate-950">Top Selling Products</h2>
            <p className="text-xs text-slate-500">Products bringing the most revenue</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          {topProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
              <SearchX className="h-9 w-9 text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">No product data available</p>
            </div>
          ) : (
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  {["Product", "SKU", "Qty Sold", "Revenue", "Orders"].map((h) => (
                    <th key={h} className="px-5 py-3 text-left">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topProducts.map((p, i) => (
                  <tr key={p.product_id || i} className="transition hover:bg-[#f7fcfd]">
                    <td className="max-w-[260px] truncate px-5 py-3 font-semibold text-slate-900">
                      {p.product_title}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium text-slate-500">{p.sku || "-"}</td>
                    <td className="px-5 py-3 text-slate-700">
                      {Number(p.total_qty_sold || 0).toLocaleString()}
                    </td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{formatCurrency(p.total_revenue)}</td>
                    <td className="px-5 py-3 text-slate-700">{p.order_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};

export default ReportsPage;
