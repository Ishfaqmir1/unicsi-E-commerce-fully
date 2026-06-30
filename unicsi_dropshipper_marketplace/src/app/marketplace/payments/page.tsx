"use client";

import { useMemo, useState } from "react";
import { Column, DataTable } from "@/components/ui/data-table";
import {
  useDropshipperWallet,
  useDropshipperTransactions,
  useDropshipperSettlements,
  type TransactionEntry,
  type SettlementEntry,
} from "@/hooks/useDropshipperPayments";
import { IndianRupeeIcon, Search } from "lucide-react";

const PaymentsPage = () => {
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"transactions" | "settlements">(
    "transactions",
  );

  const { data: wallet } = useDropshipperWallet();
  const { data: transactions = [] } = useDropshipperTransactions();
  const { data: settlements = [] } = useDropshipperSettlements();

  const transactionColumns: Column<TransactionEntry>[] = [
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
      header: "Type",
      accessor: "reference_type",
      cell: (row) => (
        <span className="text-xs font-medium capitalize">{row.reference_type}</span>
      ),
    },
    {
      header: "Transaction",
      accessor: "transaction_type",
      cell: (row) => (
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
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
            row.transaction_type === "credit" ? "text-green-600" : "text-red-600"
          }`}
        >
          {row.transaction_type === "credit" ? "+" : "-"}Rs {Number(row.amount).toFixed(2)}
        </span>
      ),
    },
    {
      header: "Description",
      accessor: "description",
      cell: (row) => (
        <span className="text-xs text-gray-600">{row.description || "-"}</span>
      ),
    },
    {
      header: "Reference ID",
      accessor: "reference_id",
      cell: (row) => (
        <span className="text-xs font-medium text-blue-600">
          {row.reference_id ? `${row.reference_id.slice(0, 8)}...` : "-"}
        </span>
      ),
    },
  ];

  const settlementColumns: Column<SettlementEntry>[] = [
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
      header: "Amount",
      accessor: "amount",
      cell: (row) => (
        <span className="font-semibold text-green-600">Rs {Number(row.amount).toFixed(2)}</span>
      ),
    },
    {
      header: "Status",
      accessor: "settlement_status",
      cell: (row) => (
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            row.settlement_status === "completed"
              ? "bg-green-100 text-green-700"
              : row.settlement_status === "pending"
                ? "bg-yellow-100 text-yellow-700"
                : row.settlement_status === "processing"
                  ? "bg-blue-100 text-blue-700"
                  : "bg-red-100 text-red-700"
          }`}
        >
          {row.settlement_status}
        </span>
      ),
    },
    {
      header: "Bank Reference",
      accessor: "bank_reference",
      cell: (row) => <span className="text-xs text-gray-600">{row.bank_reference || "-"}</span>,
    },
    {
      header: "Settlement Date",
      accessor: "settlement_date",
      cell: (row) => (
        <span className="text-xs">
          {row.settlement_date
            ? new Date(row.settlement_date).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            : "-"}
        </span>
      ),
    },
  ];

  const filteredTransactions = useMemo(() => {
    if (!query) return transactions;

    const queryLower = query.toLowerCase();
    return transactions.filter((tx) => {
      return (
        tx.reference_id?.toLowerCase().includes(queryLower) ||
        tx.description?.toLowerCase().includes(queryLower)
      );
    });
  }, [query, transactions]);

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-sm text-gray-500">Payments /</p>
          <h1 className="py-1 text-xl font-bold sm:text-2xl">Payment History</h1>
        </div>

        <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3 lg:w-auto">
          <div className="flex w-full items-center gap-3 rounded-sm bg-green-100 p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white">
              <IndianRupeeIcon className="h-4 w-4 text-green-600" />
            </div>
            <div>
              <p className="text-base font-bold text-green-600">Rs {Number(wallet?.balance ?? 0).toFixed(2)}</p>
              <p className="text-xs text-black/80">Wallet Balance</p>
            </div>
          </div>

          <div className="flex w-full items-center gap-3 rounded-sm bg-purple-100 p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white">
              <IndianRupeeIcon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-base font-bold text-purple-600">Rs {Number(wallet?.totalCredit ?? 0).toFixed(2)}</p>
              <p className="text-xs text-black/80">Total Earnings</p>
            </div>
          </div>

          <div className="flex w-full items-center gap-3 rounded-sm bg-red-100 p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white">
              <IndianRupeeIcon className="h-4 w-4 text-red-600" />
            </div>
            <div>
              <p className="text-base font-bold text-red-600">Rs {Number(wallet?.totalDebit ?? 0).toFixed(2)}</p>
              <p className="text-xs text-black/80">Total Payouts</p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex gap-4 border-b">
        <button
          onClick={() => setActiveTab("transactions")}
          className={`border-b-2 pb-2 text-sm font-semibold transition-colors ${
            activeTab === "transactions"
              ? "border-black text-black"
              : "border-transparent text-gray-500 hover:text-black"
          }`}
        >
          Transactions
        </button>
        <button
          onClick={() => setActiveTab("settlements")}
          className={`border-b-2 pb-2 text-sm font-semibold transition-colors ${
            activeTab === "settlements"
              ? "border-black text-black"
              : "border-transparent text-gray-500 hover:text-black"
          }`}
        >
          Settlements / Payouts
        </button>
      </div>

      {activeTab === "transactions" && (
        <div className="my-6 flex flex-col gap-4 sm:flex-row sm:flex-wrap">
          <div className="w-full sm:flex-1">
            <label className="text-xs">Search</label>
            <div className="flex h-9 w-full items-center border bg-white">
              <input
                type="text"
                value={query}
                placeholder="Search by reference ID or description"
                onChange={(e) => setQuery(e.target.value)}
                className="h-full flex-1 px-3 text-xs outline-none"
              />
              <button className="flex h-full items-center justify-center bg-black px-3 text-white hover:bg-black/80">
                <Search className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="my-6 overflow-x-auto">
        {activeTab === "transactions" ? (
          <DataTable
            columns={transactionColumns}
            data={filteredTransactions}
            emptyMessage="No transactions found."
          />
        ) : (
          <DataTable
            columns={settlementColumns}
            data={settlements}
            emptyMessage="No settlements found."
          />
        )}
      </div>
    </>
  );
};

export default PaymentsPage;
