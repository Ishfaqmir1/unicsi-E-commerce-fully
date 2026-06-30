"use client";

import { useEffect, useState, useRef } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Plus,
  Search,
  Filter,
  MoreHorizontal,
  Ban,
  Trash2,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  History,
  AlertCircle,
} from "lucide-react";
import { Suspense } from "react";
import {
  useSuppliers,
  useDeleteSupplier,
  useBlockSupplier,
} from "@/hooks/useSuppliers";
import {
  type BulkOrderUploadResponse,
  uploadBulkOrderFile,
} from "@/hooks/useBulkOrdersAdmin";
import { API_BASE_URL } from "@/lib/api-client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getSupplierBulkOrderUploadHistory,
} from "@/hooks/useBulkOrdersAdmin"; // adjust import path as needed
import { useQuery } from "@tanstack/react-query";
import { usePermission } from "@/hooks/useAuth";

type SupplierRow = {
  supplier_id: string;
  name: string;
  email: string;
  number?: string | null;
  account_status?: string | null;
};

type UploadHistoryRecord = {
  id: string;
  supplierId: string;
  fileName: string;
  status: "SUCCESS" | "FAILED" | "PARTIAL" | string;
  uploadedAt: string;
  totalRows: number;
  successCount: number;
  errorCount: number;
  errorMessage: string | null;
  successPercentage: number;
  successFileLink: string | null;
  errorFileLink: string | null;
};

function statusBadgeVariant(
  status: string | null | undefined,
): "default" | "secondary" | "destructive" | "outline" {
  const s = (status || "pending").toLowerCase();
  if (s === "active") return "default";
  if (s === "blocked") return "destructive";
  return "secondary";
}

function uploadStatusBadgeVariant(
  status: string,
): "default" | "secondary" | "destructive" | "outline" {
  const s = status.toUpperCase();
  if (s === "SUCCESS") return "default";
  if (s === "FAILED") return "destructive";
  if (s === "PARTIAL") return "secondary";
  return "outline";
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ─── All Suppliers Table ──────────────────────────────────────────────────────

function SuppliersTable({
  page,
  onPageChange,
  search,
  canWrite,
}: {
  page: number;
  onPageChange: (nextPage: number) => void;
  search: string;
  canWrite: boolean;
}) {
  const PAGE_SIZE = 5;
  const { data: suppliers, isLoading } = useSuppliers({
    page,
    limit: PAGE_SIZE,
    search,
  });
  const deleteMutation = useDeleteSupplier();
  const blockMutation = useBlockSupplier();

  const [blockTarget, setBlockTarget] = useState<SupplierRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SupplierRow | null>(null);
  const [blockError, setBlockError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const pagination = suppliers?.pagination;
  const totalItems = Number(
    pagination?.totalItems ?? suppliers?.count ?? suppliers?.data?.length ?? 0,
  );
  const totalPages = Math.max(
    1,
    Number(pagination?.totalPages) || Math.ceil(totalItems / PAGE_SIZE) || 1,
  );
  const startItem = totalItems === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(page * PAGE_SIZE, totalItems);
  const rows = (suppliers?.data as SupplierRow[] | undefined) ?? [];

  useEffect(() => {
    if (!isLoading && page > totalPages) {
      onPageChange(totalPages);
    }
  }, [isLoading, onPageChange, page, totalPages]);

  const runBlock = async () => {
    if (!blockTarget) return;
    setBlockError(null);
    try {
      await blockMutation.mutateAsync(blockTarget.supplier_id);
      setBlockTarget(null);
    } catch (e) {
      setBlockError(
        e instanceof Error ? e.message : "Failed to block supplier",
      );
    }
  };

  const runDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.supplier_id);
      setDeleteTarget(null);
    } catch (e) {
      setDeleteError(
        e instanceof Error ? e.message : "Failed to delete supplier",
      );
    }
  };

  if (rows.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>{search.trim() ? "No suppliers match your search." : "No suppliers found."}</p>
      </div>
    );
  }
  const visiblePages =
    totalPages <= 5
      ? Array.from({ length: totalPages }, (_, i) => i + 1)
      : page <= 3
        ? [1, 2, 3, 4, 5]
        : page >= totalPages - 2
          ? [totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
          : [page - 2, page - 1, page, page + 1, page + 2];

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Phone</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((supplier) => {
            const isBlocked = supplier.account_status === "blocked";
            return (
              <TableRow key={supplier.supplier_id}>
                <TableCell className="font-medium">{supplier.name}</TableCell>
                <TableCell className="max-w-[220px] [overflow-wrap:anywhere]">
                  {supplier.email}
                </TableCell>
                <TableCell>{supplier.number || "—"}</TableCell>
                <TableCell>
                  <Badge variant={statusBadgeVariant(supplier.account_status)}>
                    {supplier.account_status || "pending"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label="Open actions"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem
                        disabled={isBlocked || blockMutation.isPending || !canWrite}
                        onClick={() => {
                          setBlockError(null);
                          setBlockTarget(supplier);
                        }}
                        className="gap-2"
                      >
                        <Ban className="h-4 w-4" />
                        Block supplier
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={deleteMutation.isPending || !canWrite}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(supplier);
                        }}
                        variant="destructive"
                        className="gap-2"
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Showing {startItem}-{endItem} of {totalItems} suppliers
        </p>
        {totalPages > 1 ? (
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {visiblePages.map((pageNum) => (
              <Button
                key={pageNum}
                variant={pageNum === page ? "default" : "outline"}
                size="sm"
                className="h-8 min-w-8 px-2"
                onClick={() => onPageChange(pageNum)}
              >
                {pageNum}
              </Button>
            ))}
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={page >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </div>

      {/* Block Dialog */}
      <AlertDialog
        open={!!blockTarget}
        onOpenChange={(open) => {
          if (!open) {
            setBlockTarget(null);
            setBlockError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Block supplier?</AlertDialogTitle>
            <AlertDialogDescription>
              {blockTarget ? (
                <>
                  <span className="font-medium text-foreground">
                    {blockTarget.name}
                  </span>{" "}
                  will not be able to use the supplier account while blocked.
                  You can contact support to reverse this if needed.
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {blockError && blockTarget ? (
            <p className="text-sm text-destructive">{blockError}</p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={blockMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={blockMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                void runBlock();
              }}
            >
              {blockMutation.isPending ? "Blocking…" : "Block supplier"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Dialog */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete supplier permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? (
                <>
                  This will remove{" "}
                  <span className="font-medium text-foreground">
                    {deleteTarget.name}
                  </span>{" "}
                  from the database. If they have products or linked records,
                  deletion may fail — use &quot;Block supplier&quot; instead.
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && deleteTarget ? (
            <p className="text-sm text-destructive">{deleteError}</p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                void runDelete();
              }}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ─── Bulk Orders Tab ──────────────────────────────────────────────────────────

type UploadStatus = "idle" | "uploading" | "success" | "error";

function downloadUploadCsv(downloadLink: string, fileName: string) {
  const url = new URL(downloadLink, API_BASE_URL).toString();
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function buildUploadErrorMessage(result: BulkOrderUploadResponse) {
  const counts =
    typeof result.errorCount === "number" ||
    typeof result.successCount === "number"
      ? ` (${result.errorCount ?? 0} error, ${result.successCount ?? 0} successful)`
      : "";
  const downloaded = result.downloadLink ? " Error CSV downloaded." : "";
return `${result.message || "CSV has validation errors"}${counts}.${downloaded}`;
}

function BulkOrdersTab() {
  const { canWrite } = usePermission('suppliers');
  const { data: suppliers } = useSuppliers({
    page: 1,
    limit: 100,
    status: "active",
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>("idle");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Only active suppliers
  const activeSuppliers =
    (suppliers?.data as SupplierRow[] | undefined)?.filter(
      (s) => (s.account_status || "").toLowerCase() === "active",
    ) ?? [];

  // Download template CSV
  const handleDownloadCSV = () => {
    const headers = [
      "*External Order Id",
      "*Product name",
      "*Product SKU Id",
      "*Product quantity",
      "*Product price",
      "*Product tax rate (in %)",
      "*Payment method",
      "*Customer name",
      "*Customer mobile no",
      "*Address line 1",
      "*Customer pincode",
      "*Weight of the Package (in Kgs)",
      "*Warehouse Id",
      "Product hsn code",
      "Product discount",
      "COD Amount",
      "Customer email",
      "Customer alternate no",
      "Address line 2",
      "*Customer city",
      "*Customer state",
      "Package Id",
      "Package Length (in cms)",
      "Package Width (in cms)",
      "Package Height (in cms)",
      "RTO Warehouse Id",
      "E-waybill Number",
      "Supplier Id",
    ];
    const exampleRow = [
      "ORD-001",
      "Sample Product",
      "SKU-001",
      "1",
      "500",
      "18",
      "Prepaid",
      "John Doe",
      "9876543210",
      "123 Main Street",
      "110001",
      "0.5",
      "WH-001",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ];
    const csvContent = [
      headers.map((h) => `"${h}"`).join(","),
      exampleRow.map((v) => `"${v}"`).join(","),
    ].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "bulk_order_template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const uploadCsvFile = async (file: File, supplierId?: string) => {
    if (!file) return;
    if (!file.name.endsWith(".csv")) {
      setUploadError("Only .csv files are accepted.");
      setUploadStatus("error");
      return;
    }

    setUploadedFileName(file.name);
    setUploadStatus("uploading");
    setUploadError(null);

    try {
      const result = await uploadBulkOrderFile(file, supplierId);
      if (!result.success) {
        if (result.downloadLink) {
          downloadUploadCsv(
            result.downloadLink,
            "bulk_order_upload_errors.csv",
          );
        }
        setUploadError(buildUploadErrorMessage(result));
        setUploadStatus("error");
        return;
      }

      setUploadStatus("success");
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Upload failed. Please try again.",
      );
      setUploadStatus("error");
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      await uploadCsvFile(file);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload + Download actions */}
      <Card>
        <CardHeader>
          <CardTitle>Bulk Order File</CardTitle>
          <CardDescription>
            Upload a CSV file to create bulk orders for active suppliers, or
            download the template to get started.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={handleFileChange}
            />

            <Button
              variant="outline"
              onClick={handleDownloadCSV}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              Download Template
            </Button>

            {uploadStatus === "success" && (
              <div className="flex items-center gap-2 text-sm text-green-600">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  <span className="font-medium">{uploadedFileName}</span>{" "}
                  uploaded successfully
                </span>
              </div>
            )}
            {uploadStatus === "error" && (
              <div className="flex items-center gap-2 text-sm text-destructive">
                <XCircle className="h-4 w-4" />
                <span>{uploadError ?? "Upload failed."}</span>
              </div>
            )}
            {uploadStatus === "idle" && uploadedFileName === null && (
              <p className="text-sm text-muted-foreground flex items-center gap-1.5">
                <FileSpreadsheet className="h-4 w-4" />
                Accepted format: .csv
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Active suppliers list */}
      <Card>
        <CardHeader>
          <CardTitle>Active Suppliers</CardTitle>
          <CardDescription>
            Only active supplier accounts are listed here
          </CardDescription>
        </CardHeader>
        <CardContent>
          {activeSuppliers.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <p>No active suppliers found</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activeSuppliers.map((supplier) => (
                  <TableRow key={supplier.supplier_id}>
                    <TableCell className="font-medium">
                      {supplier.name}
                    </TableCell>
                    <TableCell className="max-w-[220px] [overflow-wrap:anywhere]">
                      {supplier.email}
                    </TableCell>
                    <TableCell>{supplier.number || "—"}</TableCell>
                    <TableCell>
                      <Badge variant="default">active</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            aria-label="Open actions"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem
                            className="gap-2"
                            disabled={!canWrite}
                            onClick={() => {
                              if (!canWrite) return;
                              const input = document.createElement("input");
                              input.type = "file";
                              input.accept = ".csv";
                              input.onchange = async (e) => {
                                const file = (e.target as HTMLInputElement)
                                  .files?.[0];
                                if (!file) return;
                                await uploadCsvFile(file, supplier.supplier_id);
                              };
                              input.click();
                            }}
                          >
                            <Upload className="h-4 w-4" />
                            Upload CSV
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Uploaded Bulk Order Products Tab ────────────────────────────────────────

function UploadHistoryTable({
  supplierId,
  page,
  limit,
}: {
  supplierId: string;
  page: number;
  limit: number;
}) {
  const { data, isError, error } = useQuery({
    queryKey: ["supplierBulkOrderHistory", supplierId, page, limit],
    queryFn: () =>
      getSupplierBulkOrderUploadHistory(supplierId, { page, limit }),
    enabled: !!supplierId,
  });

  if (isError) {
    return (
      <div className="flex items-center gap-2 text-sm text-destructive py-8 justify-center">
        <AlertCircle className="h-4 w-4" />
        <span>
          {error instanceof Error
            ? error.message
            : "Failed to load upload history."}
        </span>
      </div>
    );
  }

  const records = data?.data?.records as UploadHistoryRecord[] | undefined;

  if (!records || records.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <History className="h-8 w-8 mx-auto mb-2 opacity-40" />
        <p>No upload history found for this supplier.</p>
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>File Name</TableHead>
          <TableHead>Uploaded At</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-center">Total Rows</TableHead>
          <TableHead className="text-center">Success</TableHead>
          <TableHead className="text-center">Errors</TableHead>
          <TableHead className="text-right">Downloads</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {records.map((record) => {
          const isSuccess = record.status.toUpperCase() === "SUCCESS";
          const isFailed = record.status.toUpperCase() === "FAILED";
          const isPartial = record.status.toUpperCase() === "PARTIAL";

          return (
            <TableRow key={record.id}>
              <TableCell className="font-medium max-w-[200px] truncate">
                {record.fileName}
              </TableCell>
              <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                {formatDate(record.uploadedAt)}
              </TableCell>
              <TableCell>
                <Badge variant={uploadStatusBadgeVariant(record.status)}>
                  {record.status}
                </Badge>
              </TableCell>
              <TableCell className="text-center">{record.totalRows}</TableCell>
              <TableCell className="text-center">
                <span className="text-green-600 font-medium">
                  {record.successCount}
                </span>
                {record.successPercentage != null && (
                  <span className="text-muted-foreground text-xs ml-1">
                    ({record.successPercentage}%)
                  </span>
                )}
              </TableCell>
              <TableCell className="text-center">
                <span
                  className={
                    record.errorCount > 0
                      ? "text-destructive font-medium"
                      : "text-muted-foreground"
                  }
                >
                  {record.errorCount}
                </span>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-2">
                  {/* Success file download */}
                  {record.successFileLink && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1.5 text-xs text-green-700 border-green-200 hover:bg-green-50"
                      onClick={() =>
                        downloadUploadCsv(
                          record.successFileLink!,
                          `${record.fileName.replace(".csv", "")}_success.csv`,
                        )
                      }
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Success CSV
                    </Button>
                  )}

                  {/* Error file download */}
                  {record.errorFileLink && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1.5 text-xs text-destructive border-red-200 hover:bg-red-50"
                      onClick={() =>
                        downloadUploadCsv(
                          record.errorFileLink!,
                          `${record.fileName.replace(".csv", "")}_errors.csv`,
                        )
                      }
                    >
                      <XCircle className="h-3 w-3" />
                      Error CSV
                    </Button>
                  )}

                  {/* No downloads available */}
                  {!record.successFileLink && !record.errorFileLink && (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function UploadedBulkOrderProductsTab() {
  const { data: suppliers } = useSuppliers({
    page: 1,
    limit: 200,
  });
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("");
  const [page, setPage] = useState(1);
  const limit = 20;

  const allSuppliers = (suppliers?.data as SupplierRow[] | undefined) ?? [];

  // Find selected supplier details
  const selectedSupplier = allSuppliers.find(
    (s) => s.supplier_id === selectedSupplierId,
  );

  // Fetch history data (for pagination metadata)
  const { data: historyData } = useQuery({
    queryKey: ["supplierBulkOrderHistory", selectedSupplierId, page, limit],
    queryFn: () =>
      getSupplierBulkOrderUploadHistory(selectedSupplierId, { page, limit }),
    enabled: !!selectedSupplierId,
  });

  const totalPages = historyData?.data?.totalPages ?? 1;
  const total = historyData?.data?.total ?? 0;

  return (
    <div className="space-y-6">
      {/* Supplier Selector */}
      <Card>
        <CardHeader>
          <CardTitle>Select Supplier</CardTitle>
          <CardDescription>
            Choose a supplier to view their bulk order upload history
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Select
            value={selectedSupplierId}
            onValueChange={(val) => {
              setSelectedSupplierId(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-72">
              <SelectValue placeholder="Select a supplier..." />
            </SelectTrigger>
            <SelectContent>
              {allSuppliers.length === 0 ? (
                <SelectItem value="__none__" disabled>
                  No suppliers found
                </SelectItem>
              ) : (
                allSuppliers.map((s) => (
                  <SelectItem key={s.supplier_id} value={s.supplier_id}>
                    <span className="flex items-center gap-2">
                      {s.name}
                      <Badge
                        variant={statusBadgeVariant(s.account_status)}
                        className="text-[10px] py-0 h-4"
                      >
                        {s.account_status || "pending"}
                      </Badge>
                    </span>
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Upload History Table */}
      {selectedSupplierId ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <History className="h-5 w-5 text-muted-foreground" />
                  Upload History
                </CardTitle>
                <CardDescription>
                  Showing bulk order upload records for{" "}
                  <span className="font-medium text-foreground">
                    {selectedSupplier?.name ?? selectedSupplierId}
                  </span>
                  {total > 0 && (
                    <span className="ml-1 text-muted-foreground">
                      · {total} record{total !== 1 ? "s" : ""}
                    </span>
                  )}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <UploadHistoryTable
              supplierId={selectedSupplierId}
              page={page}
              limit={limit}
            />

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <p className="text-sm text-muted-foreground">
                  Page {page} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
          <History className="h-10 w-10 opacity-30" />
          <p className="text-sm">
            Select a supplier above to view their upload history
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SuppliersPage() {
  const [supplierSearch, setSupplierSearch] = useState("")
  const [supplierPage, setSupplierPage] = useState(1)
  const { canWrite } = usePermission('suppliers')

  useEffect(() => {
    setSupplierPage(1)
  }, [supplierSearch])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Suppliers</h1>
          <p className="text-muted-foreground">
            Manage and monitor all supplier accounts
          </p>
        </div>
        <Button className="my-button hover:my-button" disabled={!canWrite}>
          <Plus className="w-4 h-4 mr-2" />
          Add Supplier
        </Button>
      </div>

      <Tabs defaultValue="all-suppliers">
        <TabsList>
          <TabsTrigger value="all-suppliers">All Suppliers</TabsTrigger>
          <TabsTrigger value="bulk-orders">Upload Bulk Order</TabsTrigger>
          <TabsTrigger value="upload-history">
            Uploaded Bulk Order Products
          </TabsTrigger>
        </TabsList>

        {/* ── Tab 1: All Suppliers ── */}
        <TabsContent value="all-suppliers" className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Supplier Filters</CardTitle>
            </CardHeader>
            <CardContent className="flex gap-4">
              <div className="flex-1 flex items-center gap-2 bg-input px-3 py-2 rounded-lg">
                <Search className="w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search suppliers..."
                  className="bg-transparent flex-1 outline-none text-sm"
                  value={supplierSearch}
                  onChange={(event) => setSupplierSearch(event.target.value)}
                />
              </div>
              <Button variant="outline">
                <Filter className="w-4 h-4 mr-2" />
                Filters
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Suppliers List</CardTitle>
              <CardDescription>Showing all supplier accounts</CardDescription>
            </CardHeader>
            <CardContent>
              <Suspense fallback={null}>
                <SuppliersTable
                  page={supplierPage}
                  onPageChange={setSupplierPage}
                  search={supplierSearch}
                  canWrite={canWrite}
                />
              </Suspense>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Tab 2: Bulk Orders ── */}
        <TabsContent value="bulk-orders" className="mt-6">
          <Suspense fallback={null}>
            <BulkOrdersTab />
          </Suspense>
        </TabsContent>

        {/* ── Tab 3: Uploaded Bulk Order Products ── */}
        <TabsContent value="upload-history" className="mt-6">
          <Suspense fallback={null}>
            <UploadedBulkOrderProductsTab />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );
}

