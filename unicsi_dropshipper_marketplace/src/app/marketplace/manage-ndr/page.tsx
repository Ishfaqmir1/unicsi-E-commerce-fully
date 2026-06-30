"use client";

import { useState, useMemo } from "react";
import { ActiveTabs, TabItem } from "@/components/ui/active-tabs";
import { DataTable, Column } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { BulkActionDropdown } from "@/components/ui/bulk-action-dropdown";
import { Upload, RotateCcw, PackageX } from "lucide-react";
import { useNdrCases, useRespondToNdr } from "@/hooks/useNdr";
import { toast } from "sonner";

type NdrData = {
  ndrId: string;
  dateTime: string;
  orderIds: string;
  productDetails: string;
  payment: string;
  customerDetails: string;
  customerPhone: string;
  shipmentDetails: string;
  deliveryAttempts: number;
  reason: string;
  ndrStatus: string;
  status: string;
};

const NDR_STATUS_MAP: Record<string, string> = {
  created: "FAILED_DELIVERY",
  action_pending: "FAILED_DELIVERY",
  reattempt: "OUT_FOR_DELIVERY",
  closed: "DELIVERED",
  rto: "RTO",
};

const NDR_TABS: TabItem[] = [
  { label: "Failed Delivery", value: "FAILED_DELIVERY" },
  { label: "Out for Delivery", value: "OUT_FOR_DELIVERY" },
  { label: "Delivered", value: "DELIVERED" },
  { label: "RTO", value: "RTO" },
];

export default function ManageNdr() {
  const [activeTab, setActiveTab] = useState("FAILED_DELIVERY");
  const { data: ndrResponse } = useNdrCases();
  const respondToNdr = useRespondToNdr();
  const [actingIds, setActingIds] = useState<Set<string>>(new Set());

  /* ---------------- MAP API DATA TO TABLE ROWS ---------------- */
  const ndrOrders: NdrData[] = useMemo(() => {
    const cases = ndrResponse?.data;
    if (!Array.isArray(cases)) return [];
    return cases.flatMap((entry: any) =>
      (entry.ndr_cases || []).map((ndr: any) => ({
        ndrId: ndr.ndr_id,
        dateTime: ndr.createdAt
          ? new Date(ndr.createdAt).toLocaleString()
          : "-",
        orderIds: entry.order_name || entry.order_id,
        productDetails: entry.item?.title || "-",
        payment: "Prepaid",
        customerDetails: entry.customer?.name || "-",
        customerPhone: entry.customer?.phone || "-",
        shipmentDetails: `${entry.tracking?.carrier || "N/A"} | ${entry.tracking?.awb || "N/A"}`,
        deliveryAttempts: 1,
        reason: ndr.reason?.replace(/_/g, " ") || "-",
        ndrStatus: ndr.status,
        status: NDR_STATUS_MAP[ndr.status] || "FAILED_DELIVERY",
      }))
    );
  }, [ndrResponse]);

  /* ---------------- NDR ACTIONS ---------------- */
  const handleNdrAction = (ndrId: string, action: "reattempt" | "rto") => {
    if (actingIds.has(ndrId)) return;
    setActingIds((prev) => new Set(prev).add(ndrId));

    respondToNdr.mutate(
      { ndrId, action },
      {
        onSuccess: () => {
          toast.success(
            action === "reattempt"
              ? "Reattempt requested successfully"
              : "RTO accepted"
          );
        },
        onError: (error: any) => {
          toast.error(error?.data?.message || error?.message || "Action failed");
        },
        onSettled: () => {
          setActingIds((prev) => {
            const next = new Set(prev);
            next.delete(ndrId);
            return next;
          });
        },
      }
    );
  };

  /* ---------------- FILTER DATA ---------------- */
  const filteredData = useMemo(() => {
    return ndrOrders.filter((order) => order.status === activeTab);
  }, [activeTab, ndrOrders]);

  /* ---------------- TABLE COLUMNS ---------------- */
  const columns: Column<NdrData>[] = [
    {
      header: "Date & Time",
      accessor: "dateTime",
    },
    {
      header: "Order IDs",
      accessor: "orderIds",
    },
    {
      header: "Product Details",
      accessor: "productDetails",
    },
    {
      header: "Payment",
      accessor: "payment",
      cell: (row) => (
        <span
          className={`px-2 py-1 rounded-full text-xs font-medium ${
            row.payment === "Prepaid"
              ? "bg-green-100 text-green-600"
              : "bg-yellow-100 text-yellow-600"
          }`}
        >
          {row.payment}
        </span>
      ),
    },
    {
      header: "Customer Details",
      accessor: "customerDetails",
    },
    {
      header: "Shipment Details",
      accessor: "shipmentDetails",
    },
    {
      header: "Reason",
      accessor: "reason",
      cell: (row) => (
        <span className="text-xs capitalize text-gray-700">{row.reason}</span>
      ),
    },
    {
      header: "# Delivery Attempts",
      accessor: "deliveryAttempts",
      cell: (row) => (
        <span className="font-medium text-sm">{row.deliveryAttempts}</span>
      ),
    },
    {
      header: "Actions",
      accessor: "ndrId",
      cell: (row) => {
        const isActing = actingIds.has(row.ndrId);
        if (row.ndrStatus === "closed" || row.ndrStatus === "rto") {
          return (
            <span className="inline-flex rounded-lg bg-[#f0f0ec] px-3 py-1.5 text-xs font-semibold text-[#888] capitalize">
              {row.ndrStatus}
            </span>
          );
        }
        return (
          <div className="flex gap-1.5">
            <Button
              size="sm"
              className="text-xs gap-1 bg-linear-to-r from-[#0097b2] to-[#7ed957] text-white"
              disabled={isActing}
              onClick={() => handleNdrAction(row.ndrId, "reattempt")}
            >
              {isActing ? <RotateCcw className="h-3 w-3 animate-spin" /> : null}
              Reattempt
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-xs gap-1 border-red-300 text-red-600 hover:bg-red-50"
              disabled={isActing}
              onClick={() => handleNdrAction(row.ndrId, "rto")}
            >
              <PackageX className="h-3 w-3" />
              RTO
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="p-6 space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold">Manage NDR</h1>
        <p className="mt-2 text-sm text-black">
          All orders with at least one failed delivery attempt will be shown
          here.
        </p>
      </div>

      <div className="flex justify-end gap-3">
        <BulkActionDropdown
          items={[
            {
              label: "Reattempt All",
              onClick: () => {
                const pending = ndrOrders.filter(
                  (o) => o.status === "FAILED_DELIVERY"
                );
                if (!pending.length) {
                  toast.info("No pending NDR cases to reattempt");
                  return;
                }
                for (const o of pending) handleNdrAction(o.ndrId, "reattempt");
              },
            },
            {
              label: "RTO All",
              onClick: () => {
                const pending = ndrOrders.filter(
                  (o) => o.status === "FAILED_DELIVERY"
                );
                if (!pending.length) {
                  toast.info("No pending NDR cases for RTO");
                  return;
                }
                for (const o of pending) handleNdrAction(o.ndrId, "rto");
              },
            },
          ]}
        />
        <button
          onClick={() => {
            const csvRows = [
              ["Date", "Order", "Product", "Customer", "Shipment", "Reason", "Status"],
              ...ndrOrders.map((o) => [o.dateTime, o.orderIds, o.productDetails, o.customerDetails, o.shipmentDetails, o.reason, o.ndrStatus]),
            ];
            const csv = csvRows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
            const blob = new Blob([csv], { type: "text/csv" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `ndr-export-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="flex items-center gap-2 px-4 py-2 border  bg-[#f8f8f8] hover:bg-slate-50 transition text-xs font-semibold"
        >
          <Upload className="w-4 h-4 text-black" />
          Export
        </button>
      </div>

      {/* Tabs */}
      <div className="sm:hidden">
        <div className="grid grid-cols-2 gap-2">
          {NDR_TABS.map((tab) => {
            const isActive = activeTab === tab.value;

            return (
              <button
                key={`${tab.value}-mobile`}
                type="button"
                onClick={() => setActiveTab(tab.value)}
                className={`rounded-xl border px-3 py-3 text-sm font-semibold text-left transition-colors ${
                  isActive
                    ? "border-black bg-black text-white"
                    : "border-black/10 bg-[#f8f8f8] text-black"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="hidden sm:block">
        <ActiveTabs tabs={NDR_TABS} active={activeTab} onChange={setActiveTab} />
      </div>

      {/* Table */}
      <DataTable
        columns={columns}
        data={filteredData}
        emptyMessage="No NDR orders in this tab yet."
      />
    </div>
  );
}
