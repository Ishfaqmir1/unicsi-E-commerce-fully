"use client";
import { Column, DataTable } from "@/components/ui/data-table";
import {
  useDropshipperTransactions,
  useDropshipperWallet,
  type TransactionEntry,
} from "@/hooks/useDropshipperPayments";
import { Loader2 } from "lucide-react";
import { useState } from "react";

const OrderPaymentTrackerPage = () => {
  const [typeFilter, setTypeFilter] = useState("");
  const { data: wallet, isLoading: walletLoading } = useDropshipperWallet();
  const { data: transactions, isLoading: txLoading } =
    useDropshipperTransactions(typeFilter ? { type: typeFilter } : {});

  const columns: Column<TransactionEntry>[] = [
    {
      header: "Date",
      accessor: "createdAt",
      cell: (row) => (
        <span className="text-xs">
          {new Date(row.createdAt).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
        </span>
      ),
    },
    {
      header: "Reference Type",
      accessor: "reference_type",
      cell: (row) => (
        <span className="capitalize text-xs font-medium px-2 py-0.5 rounded bg-gray-100">
          {row.reference_type}
        </span>
      ),
    },
    {
      header: "Transaction",
      accessor: "transaction_type",
      cell: (row) => (
        <span
          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
            row.transaction_type === "credit"
              ? "bg-green-100 text-green-700"
              : "bg-red-100 text-red-700"
          }`}
        >
          {row.transaction_type === "credit" ? "Credit" : "Debit"}
        </span>
      ),
    },
    {
      header: "Amount",
      accessor: "amount",
      cell: (row) => (
        <span
          className={`font-semibold ${
            row.transaction_type === "credit"
              ? "text-green-600"
              : "text-red-600"
          }`}
        >
          {row.transaction_type === "credit" ? "+" : "-"}₹
          {Number(row.amount).toFixed(2)}
        </span>
      ),
    },
    {
      header: "Description",
      accessor: "description",
      cell: (row) => (
        <span className="text-xs text-gray-600">
          {row.description || "—"}
        </span>
      ),
    },
    {
      header: "Reference ID",
      accessor: "reference_id",
      cell: (row) => (
        <span className="font-medium text-xs text-blue-600">
          {row.reference_id ? row.reference_id.slice(0, 12) + "..." : "—"}
        </span>
      ),
    },
  ];

  const orderCount = transactions?.filter(
    (t) => t.reference_type === "order" || t.reference_type === "order_item"
  ).length ?? 0;

  const netPayment =
    transactions?.reduce((sum, t) => {
      const amt = Number(t.amount);
      return t.transaction_type === "credit" ? sum + amt : sum - amt;
    }, 0) ?? 0;

  return (
    <>
      <div className="flex justify-between items-center border-b pb-4">
        <div>
          <p className="text-base text-gray-500">Payments /</p>
          <h1 className="text-2xl text-black font-bold py-1">
            Order Payment Tracker
          </h1>
        </div>
        <div className="flex gap-3">
          <div className="flex flex-col">
            <label className="text-xs p-1">Type</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="border rounded px-3 py-1.5 text-sm"
            >
              <option value="">All</option>
              <option value="order">Order</option>
              <option value="order_item">Order Item</option>
              <option value="payout">Payout</option>
              <option value="refund">Refund</option>
              <option value="rto">RTO</option>
              <option value="commission">Commission</option>
            </select>
          </div>
        </div>
      </div>
      <div className="py-4 border-b">
        <p className="text-sm text-gray-600">
          Total Order Transactions: {txLoading ? "..." : orderCount}
        </p>
        <h3 className="text-lg font-bold py-1">
          Net Balance:{" "}
          {walletLoading ? (
            <Loader2 className="w-4 h-4 animate-spin inline" />
          ) : (
            <span className="text-green-600">
              ₹{wallet?.balance?.toFixed(2) ?? "0.00"}
            </span>
          )}
        </h3>
      </div>
      <div>
        <h3 className="text-lg font-bold py-6">Transaction Details</h3>
        {txLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
          </div>
        ) : (
          <div className="overflow-hidden ii">
            <DataTable
              columns={columns}
              data={transactions ?? []}
              emptyMessage="No order payment records found."
            />
          </div>
        )}
      </div>
    </>
  );
};

export default OrderPaymentTrackerPage;
