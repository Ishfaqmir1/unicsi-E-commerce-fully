"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CircleDollarSign,
  Package,
  RefreshCcw,
  Search,
  ShieldCheck,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type SmartPricingLedgerRow,
  useSmartPricing,
  useUpdateSmartPricingProduct,
} from "@/hooks/useSmartPricing";

const PAGE_SIZE = 25;

const formatCurrency = (value: number) => {
  const safe = Number.isFinite(value) ? value : 0;
  return `\u20b9${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
};

function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1) return null;

  const pages = useMemo(() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, idx) => idx + 1);
    if (page <= 3) return [1, 2, 3, 4, 5];
    if (page >= totalPages - 2) {
      return [totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [page - 2, page - 1, page, page + 1, page + 2];
  }, [page, totalPages]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={page <= 1}
        onClick={() => onPageChange(Math.max(1, page - 1))}
      >
        Prev
      </Button>
      {pages.map((item) => (
        <Button
          key={item}
          type="button"
          size="sm"
          variant={item === page ? "default" : "outline"}
          onClick={() => onPageChange(item)}
        >
          {item}
        </Button>
      ))}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={page >= totalPages}
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
      >
        Next
      </Button>
    </div>
  );
}

export default function SmartPricingPage() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [editingRow, setEditingRow] = useState<SmartPricingLedgerRow | null>(null);
  const [minSpDraft, setMinSpDraft] = useState("");
  const [transferDraft, setTransferDraft] = useState("");
  const [courierDraft, setCourierDraft] = useState("");
  const [platformDraft, setPlatformDraft] = useState("");

  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const { data, isError, error, refetch } = useSmartPricing({
    page,
    limit: PAGE_SIZE,
    search,
  });

  const updateProduct = useUpdateSmartPricingProduct();

  const applySearch = (rawValue: string) => {
    const nextSearch = rawValue.trim();
    setPage((prev) => (prev === 1 ? prev : 1));
    setSearch((prev) => (prev === nextSearch ? prev : nextSearch));
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      applySearch(searchInput);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const rows = data?.ledger.rows ?? [];
  const hasResolvedData = Boolean(data);
  const pagination = data?.ledger.pagination;
  const totalPages = pagination?.totalPages ?? 1;
  const currentPage = pagination?.page ?? page;
  const uniqueCategoriesCount = useMemo(
    () => new Set(rows.map((row) => row.category_id)).size,
    [rows],
  );
  const avgBaseCostInResults = useMemo(() => {
    if (!rows.length) return 0;
    const totalBase = rows.reduce((sum, row) => {
      const base = Number(row.base_price);
      return sum + (Number.isFinite(base) ? base : 0);
    }, 0);
    return totalBase / rows.length;
  }, [rows]);
  const apiErrorDetail =
    error &&
    typeof error === "object" &&
    "data" in error &&
    typeof (error as { data?: { detail?: unknown } }).data?.detail === "string"
      ? String((error as { data?: { detail?: string } }).data?.detail || "")
      : "";

  const openProductEditor = (row: SmartPricingLedgerRow) => {
    setEditingRow(row);
    setMinSpDraft(String(Math.round(row.selling_price || row.min_sp_enforced || row.suggested_sp || 0)));
    setTransferDraft(String(row.transfer_price ?? 0));
    setCourierDraft(String(row.courier_charge ?? 0));
    setPlatformDraft(String(row.platform_fee ?? 0));
  };

  const saveProductAdjust = async () => {
    if (!editingRow) return;
    setFeedback(null);
    setFeedbackError(null);
    const minSpValue = Number(minSpDraft);
    if (!Number.isFinite(minSpValue) || minSpValue < 0) {
      setFeedbackError("Selling price must be a non-negative number.");
      return;
    }
    const transferValue = Number(transferDraft);
    if (!Number.isFinite(transferValue) || transferValue < 0) {
      setFeedbackError("TP must be a non-negative number.");
      return;
    }
    const courierValue = Number(courierDraft);
    if (!Number.isFinite(courierValue) || courierValue < 0) {
      setFeedbackError("Shipping fee must be a non-negative number.");
      return;
    }
    const platformValue = Number(platformDraft);
    if (!Number.isFinite(platformValue) || platformValue < 0) {
      setFeedbackError("Platform fee must be a non-negative number.");
      return;
    }
    try {
      const response = await updateProduct.mutateAsync({
        variant_id: editingRow.variant_id,
        selling_price: minSpValue,
        transfer_price: transferValue,
        courier_charge: courierValue,
        platform_fee: platformValue,
      });
      await refetch();
      const payload =
        response && typeof response === "object" && "data" in response
          ? (response as { data?: any }).data
          : null;
      const applied = Number(payload?.selling_price ?? payload?.applied_selling_price);
      setFeedback(
        `Pricing updated for ${editingRow.product_name}. Selling price ${formatCurrency(
          Number.isFinite(applied) ? applied : minSpValue,
        )}.`,
      );
      setEditingRow(null);
    } catch (mutationError) {
      setFeedbackError(
        mutationError instanceof Error ? mutationError.message : "Failed to update product pricing.",
      );
    }
  };

  const busy = updateProduct.isPending;

  const adjustPreview = useMemo(() => {
    if (!editingRow) return null;

    const parsedTransfer = Number(transferDraft);
    const parsedCourier = Number(courierDraft);
    const parsedPlatform = Number(platformDraft);
    const transfer = Number.isFinite(parsedTransfer)
      ? Math.max(0, parsedTransfer)
      : Number(editingRow.transfer_price) || 0;
    const courier = Number.isFinite(parsedCourier)
      ? Math.max(0, parsedCourier)
      : Number(editingRow.courier_charge) || 0;
    const platform = Number.isFinite(parsedPlatform)
      ? Math.max(0, parsedPlatform)
      : Number(editingRow.platform_fee) || 0;

    const base = Math.max(0, transfer + courier + platform);
    return {
      base,
    };
  }, [courierDraft, editingRow, platformDraft, transferDraft]);

  useEffect(() => {
    if (!editingRow) return;
    const baseValue = Number(adjustPreview?.base);
    if (!Number.isFinite(baseValue)) return;
    setMinSpDraft(String(Math.round(Math.max(0, baseValue))));
  }, [adjustPreview?.base, editingRow]);

  return (
    <div className="space-y-5 rounded-xl bg-slate-50 p-4 text-slate-900 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Smart Pricing & Profit Engine</h1>
          <p className="text-sm text-slate-600">
            Approved supplier products with live pricing controls.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refetch()}
          >
            <RefreshCcw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {feedback ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {feedback}
        </div>
      ) : null}
      {feedbackError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {feedbackError}
        </div>
      ) : null}

      {isError ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="space-y-2 py-5">
            <p className="text-sm font-semibold text-red-700">Unable to load smart pricing data.</p>
            <p className="text-sm text-slate-700">
              {error instanceof Error ? error.message : "Unknown error"}
            </p>
            {apiErrorDetail ? (
              <p className="text-xs text-slate-600">Details: {apiErrorDetail}</p>
            ) : null}
            <Button type="button" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="flex items-start justify-between pt-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Ledger Products</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {data?.ledger.totals.total_rows ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">Approved products available to adjust</p>
            </div>
            <div className="rounded-md bg-cyan-50 p-2 text-cyan-700">
              <Package className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="flex items-start justify-between pt-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Current Results</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {data?.ledger.totals.filtered_rows ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">Rows after search and filter</p>
            </div>
            <div className="rounded-md bg-emerald-50 p-2 text-emerald-700">
              <Search className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="flex items-start justify-between pt-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Categories in Result</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {uniqueCategoriesCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">Unique categories on current page</p>
            </div>
            <div className="rounded-md bg-blue-50 p-2 text-blue-700">
              <ShieldCheck className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="flex items-start justify-between pt-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Avg Base Cost</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {formatCurrency(avgBaseCostInResults)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Average TP + Courier + Platform in current results</p>
            </div>
            <div className="rounded-md bg-amber-50 p-2 text-amber-700">
              <CircleDollarSign className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-slate-200 bg-white shadow-sm">
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full max-w-[320px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applySearch(searchInput);
                  }
                }}
                className="border-slate-200 bg-white pl-9 text-sm text-slate-900"
                placeholder="Search by product, SKU, category"
              />
            </div>
          </div>
          <CardDescription className="text-slate-600">
            Approved product pricing ledger with live base-cost calculation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>TP</TableHead>
                  <TableHead>Courier</TableHead>
                  <TableHead>Platform Fee</TableHead>
                  <TableHead>Base Cost</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!hasResolvedData ? null : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-slate-500">
                      No rows found for current filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => {
                    return (
                      <TableRow key={row.variant_id}>
                        <TableCell>
                          <p className="font-semibold text-slate-900">{row.product_name}</p>
                          <p className="text-xs text-slate-500">
                            {row.category_name}{" "}
                            {row.sku ? <span className="ml-1">| {row.sku}</span> : null}
                          </p>
                        </TableCell>
                        <TableCell>{formatCurrency(row.transfer_price)}</TableCell>
                        <TableCell>{formatCurrency(row.courier_charge)}</TableCell>
                        <TableCell>{formatCurrency(row.platform_fee)}</TableCell>
                        <TableCell className="font-semibold text-slate-900">
                          {formatCurrency(row.base_price)}
                          <p className="text-[11px] font-medium text-slate-500">
                            TP + Courier + Platform
                          </p>
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openProductEditor(row)}
                          >
                            Adjust
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex justify-end border-t pt-4">
            <Pagination page={currentPage} totalPages={totalPages} onPageChange={setPage} />
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(editingRow)} onOpenChange={(open) => (!open ? setEditingRow(null) : null)}>
        <DialogContent className="border-slate-200 bg-white text-slate-900 sm:max-w-2xl">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-3xl font-semibold text-slate-900">Adjust selling price</DialogTitle>
            <DialogDescription className="text-lg text-slate-600">
              {editingRow
                ? `${editingRow.product_name} \u00b7 ${editingRow.category_name}${
                    editingRow.sku ? ` \u00b7 ${editingRow.sku}` : ""
                  }`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">TP</p>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={transferDraft}
                  onChange={(event) => setTransferDraft(event.target.value)}
                  className="mt-2 border-slate-200 bg-white text-base font-semibold text-slate-900"
                />
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">Courier</p>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={courierDraft}
                  onChange={(event) => setCourierDraft(event.target.value)}
                  className="mt-2 border-slate-200 bg-white text-base font-semibold text-slate-900"
                />
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">Platform</p>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={platformDraft}
                  onChange={(event) => setPlatformDraft(event.target.value)}
                  className="mt-2 border-slate-200 bg-white text-base font-semibold text-slate-900"
                />
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">Base Price</p>
                <p className="mt-1 text-2xl font-semibold text-slate-900">
                  {formatCurrency(adjustPreview?.base ?? 0)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-2xl font-semibold text-slate-900">New selling price (\u20b9)</Label>
              <Input
                type="number"
                min={0}
                step="1"
                value={minSpDraft}
                onChange={(event) => setMinSpDraft(event.target.value)}
                className="h-12 border-cyan-300 bg-white text-2xl font-semibold text-cyan-800"
              />
              <p className="text-xs text-slate-500">
                TP + Shipping + Platform fee update product base cost. Selling price applies from this modal save.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingRow(null)}
              className="border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void saveProductAdjust()}
              disabled={busy || !editingRow}
              className="bg-cyan-600 text-white hover:bg-cyan-700"
            >
              Apply new price
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}